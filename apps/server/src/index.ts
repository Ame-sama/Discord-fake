import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { ChatMessage, ControlMode, parseVideoUrl, roomStore } from "./roomStore.js";
import { connectDB, isDbConnected } from "./db.js";
import authRouter from "./routes/auth.js";
import { RoomModel } from "./models/Room.js";
import { MessageModel } from "./models/Message.js";
import { SubtitleCacheModel } from "./models/SubtitleCache.js";
import {
  summarizeRoomChat,
  type AiKeyConfig,
  type AiProvider,
} from "./services/aiClient.js";
import {
  fetchYouTubeCaptions,
  generateSubtitlesWithGeminiVideo,
  parseSrtOrVtt,
  translateCuesProgressive,
  translateCuesWithGemini,
} from "./services/subtitleService.js";

const activeSubtitleJobs = new Map<string, number>();

function nextSubtitleJobId(roomId: string): number {
  const next = (activeSubtitleJobs.get(roomId) || 0) + 1;
  activeSubtitleJobs.set(roomId, next);
  return next;
}

function saveSubtitleCache(
  videoKey: string,
  targetLang: string,
  provider: string,
  cues: unknown[]
) {
  if (
    !isDbConnected() ||
    cues.length === 0 ||
    provider.includes("Fallback") ||
    provider.includes("No API Key")
  ) {
    return;
  }
  SubtitleCacheModel.findOneAndUpdate(
    { videoKey, targetLang },
    { videoKey, targetLang, provider, version: 3, cues, createdAt: new Date() },
    { upsert: true }
  ).catch(() => {});
}

dotenv.config();
connectDB();

const app = express();
const PORT = process.env.PORT || 4000;
const RAW_ORIGINS = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

function isAllowedOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) {
  if (!origin) {
    callback(null, true);
    return;
  }
  const clean = origin.replace(/\/$/, "");
  if (
    RAW_ORIGINS.includes(clean) ||
    clean === "http://localhost:5173" ||
    clean === "https://fakediscord-vn.vercel.app" ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(clean) ||
    /^https:\/\/([a-z0-9-]+\.)+[a-z0-9-]+\.io\.vn$/i.test(clean) ||
    /^https:\/\/[a-z0-9-]+\.io\.vn$/i.test(clean)
  ) {
    callback(null, true);
    return;
  }
  callback(new Error(`CORS blocked origin: ${origin}`));
}

app.use(cors({ origin: isAllowedOrigin, credentials: true }));
app.use(express.json());

app.use("/api/auth", authRouter);

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "watch-party-server",
    dbConnected: isDbConnected(),
    timestamp: Date.now(),
  });
});

app.get("/api/rooms", (_req, res) => {
  res.json({
    rooms: roomStore.getAllPublicRooms(),
  });
});

const ttsAudioCache = new Map<string, Buffer>();
const ttsInFlight = new Map<string, Promise<Buffer | null>>();

function getCachedTts(key: string): Buffer | undefined {
  const hit = ttsAudioCache.get(key);
  if (hit) {
    // Refresh LRU order
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTts(key: string, buf: Buffer) {
  if (buf.byteLength === 0) return;
  if (ttsAudioCache.size >= 200) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey !== undefined) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, buf);
}

app.get("/api/tts", async (req, res) => {
  const text = String(req.query.text || "").trim().slice(0, 200);
  const lang = String(req.query.lang || "vi").trim().slice(0, 10);
  if (!text) {
    res.status(400).end();
    return;
  }

  const cacheKey = `${lang}:${text}`;
  const cached = getCachedTts(cacheKey);
  if (cached) {
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(cached);
    return;
  }

  let pending = ttsInFlight.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      try {
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
          lang
        )}&q=${encodeURIComponent(text)}`;
        const upstream = await fetch(ttsUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
        });
        if (!upstream.ok) return null;
        return Buffer.from(await upstream.arrayBuffer());
      } catch {
        return null;
      }
    })();
    ttsInFlight.set(cacheKey, pending);
  }

  try {
    const buf = await pending;
    if (!buf || buf.byteLength === 0) {
      res.status(502).end();
      return;
    }
    setCachedTts(cacheKey, buf);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(buf);
  } finally {
    ttsInFlight.delete(cacheKey);
  }
});

function extractAiConfig(req: express.Request): AiKeyConfig {
  const rawProvider = String(req.headers["x-ai-provider"] || "auto")
    .trim()
    .toLowerCase();
  const provider: AiProvider =
    rawProvider === "gemini" ||
    rawProvider === "groq" ||
    rawProvider === "openrouter"
      ? rawProvider
      : "auto";

  const userGemini = String(req.headers["x-gemini-api-key"] || "").trim();
  const userGroq = String(req.headers["x-groq-api-key"] || "").trim();
  const userOpenRouter = String(
    req.headers["x-openrouter-api-key"] || ""
  ).trim();

  return {
    provider,
    geminiKey: userGemini || process.env.GEMINI_API_KEY?.trim() || "",
    groqKey: userGroq || process.env.GROQ_API_KEY?.trim() || "",
    openrouterKey:
      userOpenRouter || process.env.OPENROUTER_API_KEY?.trim() || "",
  };
}

app.post("/api/rooms/:roomId/summarize", async (req, res) => {
  const { roomId } = req.params;
  const room = roomStore.getRoom(roomId);
  if (!room) {
    res.status(404).json({ error: "Không tìm thấy phòng đang hoạt động." });
    return;
  }
  const aiConfig = extractAiConfig(req);
  const result = await summarizeRoomChat(
    room.roomName,
    room.messages,
    aiConfig
  );
  res.json(result);
});

app.post("/api/rooms/:roomId/subtitles/youtube", async (req, res) => {
  const { roomId } = req.params;
  const targetLang = String(req.body?.targetLang || "vi");
  const mode = req.body?.mode === "progressive" ? "progressive" : "full";
  const room = roomStore.getRoom(roomId);
  if (!room) {
    res.status(404).json({ error: "Không tìm thấy phòng đang hoạt động." });
    return;
  }

  const aiConfig = extractAiConfig(req);
  const videoIdSnap = room.videoState.videoIdOrSrc;
  const videoKey = `${room.videoState.videoType}:${videoIdSnap}`;
  const jobId = nextSubtitleJobId(roomId);
  const isJobValid = () =>
    activeSubtitleJobs.get(roomId) === jobId &&
    room.videoState.videoIdOrSrc === videoIdSnap;

  // 0. Check MongoDB Subtitle Cache first (instant ~50ms!)
  if (isDbConnected()) {
    try {
      const cached = await SubtitleCacheModel.findOne({
        videoKey,
        targetLang,
      }).lean();
      if (cached && cached.version === 3 && cached.cues?.length > 0) {
        room.subtitles = cached.cues;
        room.subtitleLang = targetLang;
        io.to(roomId).emit("subtitles_updated", {
          cues: cached.cues,
          targetLang,
          provider: `${cached.provider} (Cached)`,
          isPartial: false,
        });
        res.json({
          count: cached.cues.length,
          targetLang,
          provider: `${cached.provider} (Cached)`,
          isPartial: false,
        });
        return;
      }
    } catch {
      // Ignore cache read error
    }
  }

  // 1. If YouTube, try fast official captions first + translate via Gemini/Groq/OpenRouter
  if (room.videoState.videoType === "youtube") {
    const rawCues = await fetchYouTubeCaptions(videoIdSnap);
    if (rawCues.length > 0) {
      if (mode === "progressive") {
        const { firstCues, provider, hasMore, continueRemaining } =
          await translateCuesProgressive(rawCues, targetLang, aiConfig);
        if (!isJobValid()) return;

        room.subtitles = firstCues;
        room.subtitleLang = targetLang;
        io.to(roomId).emit("subtitles_updated", {
          cues: firstCues,
          targetLang,
          provider,
          isPartial: hasMore,
        });
        res.json({
          count: firstCues.length,
          targetLang,
          provider,
          isPartial: hasMore,
        });

        if (!hasMore) {
          saveSubtitleCache(videoKey, targetLang, provider, firstCues);
        } else {
          continueRemaining((cuesSoFar, prov, isDone) => {
            if (!isJobValid()) return;
            room.subtitles = cuesSoFar;
            io.to(roomId).emit("subtitles_updated", {
              cues: cuesSoFar,
              targetLang,
              provider: prov,
              isPartial: !isDone,
            });
            if (isDone) {
              saveSubtitleCache(videoKey, targetLang, prov, cuesSoFar);
            }
          }, isJobValid).catch((err) =>
            console.error("[Subtitle Progressive] Lỗi chạy nền:", err)
          );
        }
        return;
      }

      const { cues, provider } = await translateCuesWithGemini(
        rawCues,
        targetLang,
        aiConfig
      );
      if (!isJobValid()) return;
      room.subtitles = cues;
      room.subtitleLang = targetLang;

      saveSubtitleCache(videoKey, targetLang, provider, cues);

      io.to(roomId).emit("subtitles_updated", {
        cues,
        targetLang,
        provider,
        isPartial: false,
      });
      res.json({ count: cues.length, targetLang, provider, isPartial: false });
      return;
    }
  }

  // 2. No captions found (or direct MP4) -> Only Gemini can listen directly to video/audio
  if (aiConfig.provider === "groq" || aiConfig.provider === "openrouter") {
    res.status(400).json({
      error:
        "Video này không có sẵn phụ đề gốc trên YouTube. Model Groq / OpenRouter chỉ dịch được văn bản (không nghe trực tiếp luồng video). Bạn hãy chuyển sang 'Tự động' hoặc 'Gemini', hoặc tải file .srt/.vtt lên nhé!",
    });
    return;
  }

  if (mode === "progressive" && room.videoState.videoType === "youtube") {
    const firstChunk = await generateSubtitlesWithGeminiVideo(
      room.videoState.videoUrl,
      room.videoState.videoType,
      videoIdSnap,
      targetLang,
      aiConfig.geminiKey,
      { startSec: 0, endSec: 180 }
    );

    if (firstChunk.cues.length === 0) {
      res.status(400).json({
        error:
          firstChunk.error ||
          "Không thể tự động tạo phụ đề cho đoạn đầu video này. Hãy thử lại hoặc dùng file .srt/.vtt.",
      });
      return;
    }

    if (!isJobValid()) return;
    const accumulated = [...firstChunk.cues];
    room.subtitles = accumulated;
    room.subtitleLang = targetLang;

    io.to(roomId).emit("subtitles_updated", {
      cues: accumulated,
      targetLang,
      provider: firstChunk.provider,
      isPartial: true,
    });
    res.json({
      count: accumulated.length,
      targetLang,
      provider: firstChunk.provider,
      isPartial: true,
    });

    // Continue subsequent 5-minute chunks in background
    (async () => {
      const ranges = [
        { startSec: 180, endSec: 480 },
        { startSec: 480, endSec: 780 },
        { startSec: 780, endSec: 1080 },
        { startSec: 1080, endSec: 1380 },
      ];
      let lastProvider = firstChunk.provider;

      for (let idx = 0; idx < ranges.length; idx++) {
        if (!isJobValid()) return;
        const range = ranges[idx];
        const nextChunk = await generateSubtitlesWithGeminiVideo(
          room.videoState.videoUrl,
          room.videoState.videoType,
          videoIdSnap,
          targetLang,
          aiConfig.geminiKey,
          range
        );
        if (!isJobValid()) return;

        const freshCues = nextChunk.cues.filter(
          (c) => c.start >= range.startSec - 1
        );
        if (freshCues.length === 0) {
          io.to(roomId).emit("subtitles_updated", {
            cues: [...accumulated],
            targetLang,
            provider: lastProvider,
            isPartial: false,
          });
          saveSubtitleCache(videoKey, targetLang, lastProvider, accumulated);
          return;
        }

        lastProvider = nextChunk.provider || lastProvider;
        accumulated.push(...freshCues);
        accumulated.sort((a, b) => a.start - b.start);
        room.subtitles = [...accumulated];

        const isDone = idx === ranges.length - 1;
        io.to(roomId).emit("subtitles_updated", {
          cues: [...accumulated],
          targetLang,
          provider: lastProvider,
          isPartial: !isDone,
        });
        if (isDone) {
          saveSubtitleCache(videoKey, targetLang, lastProvider, accumulated);
        }
      }
    })().catch((err) =>
      console.error("[Subtitle Progressive Video] Lỗi chạy nền:", err)
    );
    return;
  }

  const aiResult = await generateSubtitlesWithGeminiVideo(
    room.videoState.videoUrl,
    room.videoState.videoType,
    videoIdSnap,
    targetLang,
    aiConfig.geminiKey
  );

  if (aiResult.cues.length === 0) {
    res.status(400).json({
      error:
        aiResult.error ||
        "Không thể tự động tạo phụ đề cho video này. Hãy dùng mục 2 (.srt/.vtt).",
    });
    return;
  }

  if (!isJobValid()) return;
  room.subtitles = aiResult.cues;
  room.subtitleLang = targetLang;

  saveSubtitleCache(videoKey, targetLang, aiResult.provider, aiResult.cues);

  io.to(roomId).emit("subtitles_updated", {
    cues: aiResult.cues,
    targetLang,
    provider: aiResult.provider,
    isPartial: false,
  });

  res.json({
    count: aiResult.cues.length,
    targetLang,
    provider: aiResult.provider,
    isPartial: false,
  });
});

app.post("/api/rooms/:roomId/subtitles/upload", async (req, res) => {
  const { roomId } = req.params;
  const content = String(req.body?.content || "");
  const targetLang = String(req.body?.targetLang || "vi");
  const mode = req.body?.mode === "progressive" ? "progressive" : "full";
  const room = roomStore.getRoom(roomId);
  if (!room) {
    res.status(404).json({ error: "Không tìm thấy phòng đang hoạt động." });
    return;
  }

  const rawCues = parseSrtOrVtt(content);
  if (rawCues.length === 0) {
    res.status(400).json({
      error: "Không đọc được phụ đề từ file. Hãy kiểm tra định dạng .srt hoặc .vtt.",
    });
    return;
  }

  const aiConfig = extractAiConfig(req);
  const videoIdSnap = room.videoState.videoIdOrSrc;
  const jobId = nextSubtitleJobId(roomId);
  const isJobValid = () =>
    activeSubtitleJobs.get(roomId) === jobId &&
    room.videoState.videoIdOrSrc === videoIdSnap;

  if (mode === "progressive") {
    const { firstCues, provider, hasMore, continueRemaining } =
      await translateCuesProgressive(rawCues, targetLang, aiConfig);
    if (!isJobValid()) return;

    room.subtitles = firstCues;
    room.subtitleLang = targetLang;
    io.to(roomId).emit("subtitles_updated", {
      cues: firstCues,
      targetLang,
      provider,
      isPartial: hasMore,
    });
    res.json({
      count: firstCues.length,
      targetLang,
      provider,
      isPartial: hasMore,
    });

    if (hasMore) {
      continueRemaining((cuesSoFar, prov, isDone) => {
        if (!isJobValid()) return;
        room.subtitles = cuesSoFar;
        io.to(roomId).emit("subtitles_updated", {
          cues: cuesSoFar,
          targetLang,
          provider: prov,
          isPartial: !isDone,
        });
      }, isJobValid).catch((err) =>
        console.error("[Subtitle Upload Progressive] Lỗi chạy nền:", err)
      );
    }
    return;
  }

  const { cues, provider } = await translateCuesWithGemini(
    rawCues,
    targetLang,
    aiConfig
  );
  if (!isJobValid()) return;
  room.subtitles = cues;
  room.subtitleLang = targetLang;

  io.to(roomId).emit("subtitles_updated", {
    cues,
    targetLang,
    provider,
    isPartial: false,
  });

  res.json({ count: cues.length, targetLang, provider, isPartial: false });
});

async function persistMessage(msg: ChatMessage) {
  if (!isDbConnected()) return;
  try {
    await MessageModel.create({
      msgId: msg.id,
      roomId: msg.roomId,
      sender: msg.sender,
      isHost: msg.isHost,
      text: msg.text,
      videoTime: msg.videoTime,
      replyTo: msg.replyTo,
      type: msg.type,
      createdAt: msg.createdAt,
    });
  } catch (err) {
    console.error("[MongoDB] Lỗi lưu tin nhắn:", err);
  }
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: isAllowedOrigin,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

interface JoinRoomPayload {
  roomId: string;
  roomName?: string;
  nickname: string;
  password?: string;
}

interface SyncActionPayload {
  roomId: string;
  action: "play" | "pause" | "seek" | "rate" | "change_video";
  currentTime: number;
  playbackRate?: number;
  videoUrl?: string;
}

interface HeartbeatPayload {
  roomId: string;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
}

const pendingHostTimers = new Map<string, NodeJS.Timeout>();

function clearPendingHostTimer(roomId: string) {
  const t = pendingHostTimers.get(roomId);
  if (t) {
    clearTimeout(t);
    pendingHostTimers.delete(roomId);
  }
}

io.on("connection", (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  socket.on("join_room", async (payload: JoinRoomPayload) => {
    const { roomId, roomName, nickname, password } = payload;
    if (!roomId) return;

    const banRemainingMs = roomStore.checkBan(roomId, nickname);
    if (banRemainingMs > 0) {
      const remainText =
        banRemainingMs >= 60_000
          ? `${Math.ceil(banRemainingMs / 60_000)} phút`
          : `${Math.ceil(banRemainingMs / 1000)} giây`;
      socket.emit("join_error", {
        message: `Bạn đã bị chủ phòng mời ra khỏi phòng. Vui lòng thử lại sau ${remainText}.`,
      });
      return;
    }

    let existingRoom = roomStore.getRoom(roomId);
    let dbRoom = null;

    if (!existingRoom && isDbConnected()) {
      try {
        dbRoom = await RoomModel.findOne({ roomId }).lean();
      } catch (err) {
        console.error("[MongoDB] Lỗi đọc phòng:", err);
      }
    }

    const requiredHash = existingRoom?.passwordHash || dbRoom?.passwordHash;
    if (requiredHash) {
      if (!password) {
        socket.emit("room_password_required", { error: "" });
        return;
      }
      const match = await bcrypt.compare(password, requiredHash);
      if (!match) {
        socket.emit("room_password_required", {
          error: "Mật khẩu phòng không chính xác.",
        });
        return;
      }
    }

    let initialMessages: ChatMessage[] = [];
    if (!existingRoom && isDbConnected()) {
      try {
        const docs = await MessageModel.find({ roomId })
          .sort({ createdAt: -1 })
          .limit(50)
          .lean();
        initialMessages = docs.reverse().map((d) => ({
          id: d.msgId,
          roomId: d.roomId,
          senderSocketId: "history",
          sender: d.sender,
          isHost: d.isHost,
          text: d.text,
          videoTime: d.videoTime,
          replyTo: d.replyTo,
          type: d.type,
          createdAt: d.createdAt,
        }));
      } catch (err) {
        console.error("[MongoDB] Lỗi tải lịch sử chat:", err);
      }
    }

    let newPasswordHash: string | undefined = requiredHash;
    if (!existingRoom && !dbRoom && password?.trim()) {
      newPasswordHash = await bcrypt.hash(password.trim(), 10);
    }

    socket.join(roomId);
    const { room, member, isNewRoom } = roomStore.joinRoom(
      roomId,
      socket.id,
      nickname,
      {
        roomName: roomName || dbRoom?.roomName,
        passwordHash: newPasswordHash,
        videoUrl: dbRoom?.videoUrl,
        controlMode: dbRoom?.controlMode,
        initialMessages,
      }
    );

    if (member.isHost && pendingHostTimers.has(roomId)) {
      clearPendingHostTimer(roomId);
      const returnMsg: ChatMessage = {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomId,
        senderSocketId: "system",
        sender: "Hệ thống",
        isHost: false,
        text: `Chủ phòng ${member.nickname} đã kết nối lại.`,
        type: "system",
        createdAt: Date.now(),
      };
      roomStore.addMessage(roomId, returnMsg);
      socket.to(roomId).emit("chat_message", returnMsg);
    }

    if (isNewRoom && isDbConnected()) {
      RoomModel.findOneAndUpdate(
        { roomId },
        {
          roomId,
          roomName: room.roomName,
          hostName: member.nickname,
          videoUrl: room.videoState.videoUrl,
          controlMode: room.controlMode,
          ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
          lastActiveAt: new Date(),
        },
        { upsert: true, new: true }
      ).catch((err) => console.error("[MongoDB] Lỗi upsert phòng:", err));
    }

    // Strip passwordHash before sending room state to client
    const safeRoom = { ...room, passwordHash: undefined };
    socket.emit("room_state", {
      room: safeRoom,
      self: member,
      serverNow: Date.now(),
    });

    const joinMsg: ChatMessage = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId,
      senderSocketId: "system",
      sender: "Hệ thống",
      isHost: false,
      text: `${member.nickname} đã tham gia phòng`,
      type: "system",
      createdAt: Date.now(),
    };
    roomStore.addMessage(roomId, joinMsg);
    socket.to(roomId).emit("chat_message", joinMsg);

    io.to(roomId).emit("members_updated", {
      members: room.members,
      hostSocketId: room.hostSocketId,
    });

    console.log(
      `[Room:${roomId}] ${member.nickname} joined (host=${member.isHost}, total=${room.members.length})`
    );
  });

  socket.on("sync_action", (payload: SyncActionPayload) => {
    const room = roomStore.getRoom(payload.roomId);
    if (!room) return;

    if (!roomStore.canControl(room, socket.id)) {
      socket.emit("sync_denied", {
        reason: "Chỉ Host mới có quyền điều khiển video trong phòng này.",
      });
      return;
    }

    const now = Date.now();
    const vs = room.videoState;

    if (payload.action === "change_video" && payload.videoUrl) {
      const parsed = parseVideoUrl(payload.videoUrl);
      vs.videoUrl = payload.videoUrl.trim();
      vs.videoType = parsed.videoType;
      vs.videoIdOrSrc = parsed.videoIdOrSrc;
      vs.currentTime = 0;
      vs.isPlaying = true;
      vs.updatedAt = now;
      room.subtitles = [];
      io.to(payload.roomId).emit("subtitles_updated", {
        cues: [],
        targetLang: room.subtitleLang || "vi",
        provider: "",
      });

      if (isDbConnected()) {
        RoomModel.updateOne(
          { roomId: payload.roomId },
          { videoUrl: vs.videoUrl, lastActiveAt: new Date() }
        ).catch(() => {});
      }
    } else {
      vs.currentTime = payload.currentTime;
      if (typeof payload.playbackRate === "number") {
        vs.playbackRate = payload.playbackRate;
      }
      if (payload.action === "play") vs.isPlaying = true;
      if (payload.action === "pause") vs.isPlaying = false;
      vs.updatedAt = now;
    }

    socket.to(payload.roomId).emit("sync_state", {
      action: payload.action,
      videoState: vs,
      actorSocketId: socket.id,
      serverNow: now,
    });
  });

  socket.on("heartbeat", (payload: HeartbeatPayload) => {
    const room = roomStore.getRoom(payload.roomId);
    if (!room || room.hostSocketId !== socket.id) return;

    const now = Date.now();
    room.videoState.currentTime = payload.currentTime;
    room.videoState.isPlaying = payload.isPlaying;
    room.videoState.playbackRate = payload.playbackRate;
    room.videoState.updatedAt = now;

    socket.to(payload.roomId).emit("heartbeat_sync", {
      videoState: room.videoState,
      serverNow: now,
    });
  });

  socket.on(
    "change_control_mode",
    (payload: { roomId: string; controlMode: ControlMode }) => {
      const room = roomStore.getRoom(payload.roomId);
      if (!room || room.hostSocketId !== socket.id) return;

      room.controlMode = payload.controlMode;
      if (isDbConnected()) {
        RoomModel.updateOne(
          { roomId: payload.roomId },
          { controlMode: room.controlMode }
        ).catch(() => {});
      }

      io.to(payload.roomId).emit("control_mode_updated", {
        controlMode: room.controlMode,
      });
    }
  );

  socket.on(
    "transfer_host",
    (payload: { roomId: string; targetSocketId: string }) => {
      const result = roomStore.transferHost(
        payload.roomId,
        socket.id,
        payload.targetSocketId
      );
      if (!result) return;

      const { room, oldHostName, newHostName } = result;
      if (isDbConnected()) {
        RoomModel.updateOne(
          { roomId: payload.roomId },
          { hostName: newHostName }
        ).catch(() => {});
      }

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomId: payload.roomId,
        senderSocketId: "system",
        sender: "Hệ thống",
        isHost: false,
        text: `${oldHostName} đã nhường quyền chủ phòng cho ${newHostName}`,
        type: "system",
        createdAt: Date.now(),
      };
      roomStore.addMessage(payload.roomId, sysMsg);
      io.to(payload.roomId).emit("chat_message", sysMsg);

      io.to(payload.roomId).emit("members_updated", {
        members: room.members,
        hostSocketId: room.hostSocketId,
      });
      io.to(payload.roomId).emit("host_transferred", {
        newHostSocketId: room.hostSocketId,
        newHostName,
      });
    }
  );

  socket.on("request_sync", (payload: { roomId: string }) => {
    const room = roomStore.getRoom(payload.roomId);
    if (!room) return;
    socket.emit("sync_state", {
      action: "seek",
      videoState: room.videoState,
      actorSocketId: room.hostSocketId,
      serverNow: Date.now(),
    });
  });

  socket.on(
    "send_message",
    (payload: {
      roomId: string;
      text: string;
      videoTime?: number;
      replyTo?: { id: string; sender: string; text: string };
    }) => {
      const text = payload.text?.trim();
      if (!text) return;
      const member = roomStore.getMember(payload.roomId, socket.id);
      if (!member) return;

      const msg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        roomId: payload.roomId,
        senderSocketId: socket.id,
        sender: member.nickname,
        isHost: member.isHost,
        text: text.slice(0, 1000),
        videoTime: payload.videoTime,
        replyTo: payload.replyTo,
        type: "user",
        createdAt: Date.now(),
      };

      roomStore.addMessage(payload.roomId, msg);
      io.to(payload.roomId).emit("chat_message", msg);
      persistMessage(msg);
    }
  );

  socket.on("typing_start", (payload: { roomId: string }) => {
    const member = roomStore.getMember(payload.roomId, socket.id);
    if (!member) return;
    socket.to(payload.roomId).emit("user_typing", {
      socketId: socket.id,
      nickname: member.nickname,
      isTyping: true,
    });
  });

  socket.on("typing_stop", (payload: { roomId: string }) => {
    const member = roomStore.getMember(payload.roomId, socket.id);
    if (!member) return;
    socket.to(payload.roomId).emit("user_typing", {
      socketId: socket.id,
      nickname: member.nickname,
      isTyping: false,
    });
  });

  socket.on("send_reaction", (payload: { roomId: string; emoji: string }) => {
    const member = roomStore.getMember(payload.roomId, socket.id);
    if (!member || !payload.emoji) return;
    io.to(payload.roomId).emit("reaction_burst", {
      id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji: payload.emoji,
      sender: member.nickname,
      xPercent: Math.floor(15 + Math.random() * 70),
    });
  });

  // WebRTC Voice Chat Signaling
  socket.on(
    "voice_join",
    (payload: { roomId: string; isMuted?: boolean }) => {
      const room = roomStore.getRoom(payload.roomId);
      const member = roomStore.getMember(payload.roomId, socket.id);
      if (!room || !member) return;

      member.inVoice = true;
      member.isMuted = Boolean(payload.isMuted);

      const existingVoicePeers = room.members
        .filter((m) => m.inVoice && m.socketId !== socket.id)
        .map((m) => ({
          socketId: m.socketId,
          nickname: m.nickname,
          isMuted: Boolean(m.isMuted),
        }));

      socket.emit("voice_peers", { peers: existingVoicePeers });
      socket.to(payload.roomId).emit("voice_user_joined", {
        socketId: socket.id,
        nickname: member.nickname,
        isMuted: member.isMuted,
      });
      io.to(payload.roomId).emit("members_updated", {
        members: room.members,
        hostSocketId: room.hostSocketId,
      });
    }
  );

  socket.on("voice_leave", (payload: { roomId: string }) => {
    const room = roomStore.getRoom(payload.roomId);
    const member = roomStore.getMember(payload.roomId, socket.id);
    if (!room || !member) return;

    member.inVoice = false;
    member.isMuted = false;
    socket.to(payload.roomId).emit("voice_user_left", { socketId: socket.id });
    io.to(payload.roomId).emit("members_updated", {
      members: room.members,
      hostSocketId: room.hostSocketId,
    });
  });

  socket.on(
    "voice_signal",
    (payload: { toSocketId: string; signal: unknown }) => {
      io.to(payload.toSocketId).emit("voice_signal", {
        fromSocketId: socket.id,
        signal: payload.signal,
      });
    }
  );

  socket.on(
    "voice_mute_state",
    (payload: { roomId: string; isMuted: boolean }) => {
      const room = roomStore.getRoom(payload.roomId);
      const member = roomStore.getMember(payload.roomId, socket.id);
      if (!room || !member) return;
      member.isMuted = payload.isMuted;
      io.to(payload.roomId).emit("members_updated", {
        members: room.members,
        hostSocketId: room.hostSocketId,
      });
    }
  );

  socket.on(
    "voice_pcm",
    (payload: { roomId: string; pcm: ArrayBuffer; sampleRate?: number }) => {
      if (!payload?.roomId || !payload?.pcm) return;
      socket.volatile.to(payload.roomId).emit("voice_pcm", {
        fromSocketId: socket.id,
        pcm: payload.pcm,
        sampleRate: payload.sampleRate || 16000,
      });
    }
  );

  socket.on(
    "kick_member",
    (payload: {
      roomId: string;
      targetSocketId: string;
      durationMinutes: number;
    }) => {
      const result = roomStore.kickMember(
        payload.roomId,
        socket.id,
        payload.targetSocketId,
        payload.durationMinutes
      );
      if (!result) return;

      const { room, kickedNickname, durationMinutes } = result;
      io.to(payload.targetSocketId).emit("kicked_from_room", {
        roomId: payload.roomId,
        durationMinutes,
        reason: `Bạn đã bị chủ phòng mời ra khỏi phòng (chờ ${durationMinutes} phút để vào lại).`,
      });
      io.sockets.sockets.get(payload.targetSocketId)?.leave(payload.roomId);

      io.to(payload.roomId).emit("voice_user_left", {
        socketId: payload.targetSocketId,
      });

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomId: payload.roomId,
        senderSocketId: "system",
        sender: "Hệ thống",
        isHost: false,
        text: `${kickedNickname} đã bị chủ phòng mời ra khỏi phòng (${durationMinutes} phút).`,
        type: "system",
        createdAt: Date.now(),
      };
      roomStore.addMessage(payload.roomId, sysMsg);
      persistMessage(sysMsg);

      io.to(payload.roomId).emit("chat_message", sysMsg);
      io.to(payload.roomId).emit("members_updated", {
        members: room.members,
        hostSocketId: room.hostSocketId,
      });
    }
  );

  socket.on("disconnect", (reason) => {
    const result = roomStore.leaveRoom(socket.id);
    if (result && result.room) {
      io.to(result.roomId).emit("voice_user_left", { socketId: socket.id });
      if (result.leftNickname && !result.silentLeave) {
        const leaveText = result.hostLeft
          ? `Chủ phòng ${result.leftNickname} đã mất kết nối. Đang chờ 1 phút trước khi tự động chuyển quyền chủ phòng...`
          : `${result.leftNickname} đã rời phòng`;
        const leaveMsg: ChatMessage = {
          id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomId: result.roomId,
          senderSocketId: "system",
          sender: "Hệ thống",
          isHost: false,
          text: leaveText,
          type: "system",
          createdAt: Date.now(),
        };
        roomStore.addMessage(result.roomId, leaveMsg);
        io.to(result.roomId).emit("chat_message", leaveMsg);
      }

      if (result.hostLeft) {
        clearPendingHostTimer(result.roomId);
        const timer = setTimeout(() => {
          pendingHostTimers.delete(result.roomId);
          const promoted = roomStore.promotePendingHost(result.roomId);
          if (!promoted) return;
          const { room: updatedRoom, newHost } = promoted;
          if (isDbConnected()) {
            RoomModel.updateOne(
              { roomId: result.roomId },
              { hostName: newHost.nickname, lastActiveAt: new Date() }
            ).catch(() => {});
          }
          const transferMsg: ChatMessage = {
            id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            roomId: result.roomId,
            senderSocketId: "system",
            sender: "Hệ thống",
            isHost: false,
            text: `Chủ phòng cũ đã vắng mặt quá 1 phút. Quyền chủ phòng được chuyển cho ${newHost.nickname}.`,
            type: "system",
            createdAt: Date.now(),
          };
          roomStore.addMessage(result.roomId, transferMsg);
          persistMessage(transferMsg);
          io.to(result.roomId).emit("chat_message", transferMsg);
          io.to(result.roomId).emit("members_updated", {
            members: updatedRoom.members,
            hostSocketId: updatedRoom.hostSocketId,
          });
        }, 60_000);
        pendingHostTimers.set(result.roomId, timer);
      }

      io.to(result.roomId).emit("members_updated", {
        members: result.room.members,
        hostSocketId: result.room.hostSocketId,
      });
    } else if (result && !result.room) {
      clearPendingHostTimer(result.roomId);
    }
    console.log(`[Socket] Disconnected: ${socket.id} (${reason})`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[Server] Running on http://localhost:${PORT}`);
});
