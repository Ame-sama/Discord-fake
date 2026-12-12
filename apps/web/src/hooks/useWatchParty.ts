import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import type {
  ChatMessage,
  ControlMode,
  FloatingReaction,
  RoomMember,
  RoomState,
  SubtitleCue,
  SyncMetrics,
  VideoState,
} from "../types/watchParty";
import type { VideoPlayerHandle } from "../components/VideoPlayer";

const DEFAULT_VIDEO_STATE: VideoState = {
  videoUrl: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
  videoType: "youtube",
  videoIdOrSrc: "jfKfPfyJRdk",
  isPlaying: false,
  currentTime: 0,
  playbackRate: 1,
  updatedAt: Date.now(),
};

interface UseWatchPartyOptions {
  roomId: string;
  roomName?: string;
  nickname: string;
  initialPassword?: string;
  playerRef: React.RefObject<VideoPlayerHandle | null>;
}

export function useWatchParty({
  roomId,
  roomName,
  nickname,
  initialPassword,
  playerRef,
}: UseWatchPartyOptions) {
  const socketRef = useRef<Socket | null>(null);
  const clockOffsetRef = useRef(0);
  const totalDriftRef = useRef(0);

  const [connected, setConnected] = useState(false);
  const [socketInstance, setSocketInstance] = useState<Socket | null>(null);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [kickedReason, setKickedReason] = useState("");
  const [roomTitle, setRoomTitle] = useState(roomName || `Phòng #${roomId}`);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [controlMode, setControlMode] = useState<ControlMode>("host-only");
  const [videoState, setVideoState] = useState<VideoState>(DEFAULT_VIDEO_STATE);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [floatingReactions, setFloatingReactions] = useState<
    FloatingReaction[]
  >([]);
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<SyncMetrics>({
    lastDriftMs: 0,
    avgDriftMs: 0,
    syncCount: 0,
  });

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const computeTargetTime = useCallback((vs: VideoState) => {
    if (!vs.isPlaying) return vs.currentTime;
    const serverNowEstimate = Date.now() + clockOffsetRef.current;
    const elapsedSec = Math.max(0, (serverNowEstimate - vs.updatedAt) / 1000);
    return vs.currentTime + elapsedSec * vs.playbackRate;
  }, []);

  const recordDrift = useCallback((driftMs: number) => {
    setMetrics((prev) => {
      const nextCount = prev.syncCount + 1;
      totalDriftRef.current += driftMs;
      return {
        lastDriftMs: driftMs,
        avgDriftMs: Math.round(totalDriftRef.current / nextCount),
        syncCount: nextCount,
      };
    });
  }, []);

  useEffect(() => {
    const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;
    const socket = io(serverUrl, {
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;
    setSocketInstance(socket);

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join_room", {
        roomId,
        roomName,
        nickname,
        password: initialPassword,
      });
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("room_password_required", (data: { error?: string }) => {
      setPasswordRequired(true);
      setPasswordError(data.error || "");
    });

    socket.on(
      "room_state",
      (data: { room: RoomState; self: RoomMember; serverNow: number }) => {
        setPasswordRequired(false);
        setPasswordError("");
        clockOffsetRef.current = data.serverNow - Date.now();
        setRoomTitle(data.room.roomName);
        setMembers(data.room.members);
        setIsHost(data.self.isHost);
        setControlMode(data.room.controlMode);
        setVideoState(data.room.videoState);
        setMessages(data.room.messages || []);
        setSubtitles(data.room.subtitles || []);

        const target = computeTargetTime(data.room.videoState);
        window.setTimeout(() => {
          playerRef.current?.applyRemoteState(data.room.videoState, target, true);
        }, 300);
      }
    );

    socket.on(
      "members_updated",
      (data: { members: RoomMember[]; hostSocketId: string }) => {
        setMembers(data.members);
        if (socket.id) {
          setIsHost(data.hostSocketId === socket.id);
        }
      }
    );

    socket.on(
      "sync_state",
      (data: {
        action: string;
        videoState: VideoState;
        serverNow: number;
      }) => {
        clockOffsetRef.current = data.serverNow - Date.now();
        setVideoState(data.videoState);
        const target = computeTargetTime(data.videoState);
        const driftMs =
          playerRef.current?.applyRemoteState(
            data.videoState,
            target,
            data.action === "seek" || data.action === "change_video"
          ) ?? 0;
        recordDrift(driftMs);
      }
    );

    socket.on(
      "heartbeat_sync",
      (data: { videoState: VideoState; serverNow: number }) => {
        clockOffsetRef.current = data.serverNow - Date.now();
        setVideoState(data.videoState);
        const target = computeTargetTime(data.videoState);
        const driftMs =
          playerRef.current?.applyRemoteState(data.videoState, target, false) ??
          0;
        recordDrift(driftMs);
      }
    );

    socket.on(
      "control_mode_updated",
      (data: { controlMode: ControlMode }) => {
        setControlMode(data.controlMode);
        showNotice(
          data.controlMode === "everyone"
            ? "Host đã cho phép mọi người điều khiển video"
            : "Host đã chuyển sang chế độ chỉ Host điều khiển"
        );
      }
    );

    socket.on("sync_denied", (data: { reason: string }) => {
      showNotice(data.reason);
    });

    socket.on(
      "host_transferred",
      (data: { newHostSocketId: string; newHostName: string }) => {
        showNotice(`Quyền chủ phòng đã được chuyển cho ${data.newHostName}`);
      }
    );

    socket.on("chat_message", (msg: ChatMessage) => {
      setMessages((prev) => [...prev, msg]);
    });

    socket.on(
      "user_typing",
      (data: { socketId: string; nickname: string; isTyping: boolean }) => {
        setTypingUsers((prev) => {
          const next = { ...prev };
          if (data.isTyping) {
            next[data.socketId] = data.nickname;
          } else {
            delete next[data.socketId];
          }
          return next;
        });
      }
    );

    socket.on("reaction_burst", (reaction: FloatingReaction) => {
      setFloatingReactions((prev) => [...prev, reaction]);
      window.setTimeout(() => {
        setFloatingReactions((prev) =>
          prev.filter((r) => r.id !== reaction.id)
        );
      }, 2300);
    });

    socket.on(
      "join_error",
      (data: { message?: string }) => {
        setJoinError(data.message || "Không thể tham gia phòng.");
      }
    );

    socket.on(
      "kicked_from_room",
      (data: { reason?: string }) => {
        setKickedReason(data.reason || "Bạn đã bị chủ phòng mời ra khỏi phòng.");
      }
    );

    socket.on(
      "subtitles_updated",
      (data: {
        cues: SubtitleCue[];
        targetLang: string;
        provider: string;
        isPartial?: boolean;
      }) => {
        setSubtitles((prev) => {
          const next = data.cues || [];
          if (next.length > 0) {
            if (!data.isPartial) {
              showNotice(
                `Đã hoàn tất ${next.length} dòng phụ đề AI (${data.provider})`
              );
            } else if (prev.length === 0) {
              showNotice(
                `Đã nạp ${next.length} dòng đầu (${data.provider}), đang dịch tiếp ngầm...`
              );
            }
          }
          return next;
        });
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
    };
  }, [
    roomId,
    roomName,
    nickname,
    initialPassword,
    playerRef,
    computeTargetTime,
    recordDrift,
    showNotice,
  ]);

  // Host sends heartbeat every 3 seconds
  useEffect(() => {
    if (!connected || !isHost) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !socketRef.current) return;
      socketRef.current.emit("heartbeat", {
        roomId,
        currentTime: player.getCurrentTime(),
        isPlaying: player.getIsPlaying(),
        playbackRate: player.getPlaybackRate(),
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [connected, isHost, roomId, playerRef]);

  const sendSyncAction = useCallback(
    (
      action: "play" | "pause" | "seek" | "rate",
      currentTime: number,
      playbackRate?: number
    ) => {
      socketRef.current?.emit("sync_action", {
        roomId,
        action,
        currentTime,
        playbackRate,
      });
    },
    [roomId]
  );

  const changeVideo = useCallback(
    (videoUrl: string) => {
      if (!isHost && controlMode === "host-only") {
        showNotice("Host đã khóa quyền đổi video & tua!");
        return;
      }
      socketRef.current?.emit("sync_action", {
        roomId,
        action: "change_video",
        currentTime: 0,
        videoUrl,
      });
      // Also update local player immediately inside user gesture
      setVideoState((prev) => {
        const trimmed = videoUrl.trim();
        let nextState: VideoState;

        const ytMatch = trimmed.match(
          /^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]{11}).*/
        );
        if (ytMatch && ytMatch[1]) {
          nextState = {
            ...prev,
            videoUrl: trimmed,
            videoType: "youtube",
            videoIdOrSrc: ytMatch[1],
            currentTime: 0,
            isPlaying: true,
            updatedAt: Date.now(),
          };
        } else if (/bilibili\.tv/i.test(trimmed)) {
          const langMatch = trimmed.match(/bilibili\.tv\/([a-z]{2})\//i);
          const lang = langMatch ? langMatch[1] : "vi";
          const videoMatch = trimmed.match(/\/video\/(\d+)/i);
          const playEpMatch = trimmed.match(/\/play\/\d+\/(\d+)/i);
          const embedMatch = trimmed.match(/\/embed\/(\d+)/i);
          const id = videoMatch?.[1] || playEpMatch?.[1] || embedMatch?.[1];
          const embedUrl = id
            ? `https://www.bilibili.tv/${lang}/embed/${id}`
            : trimmed;
          nextState = {
            ...prev,
            videoUrl: trimmed,
            videoType: "bilibili",
            videoIdOrSrc: embedUrl,
            currentTime: 0,
            isPlaying: true,
            updatedAt: Date.now(),
          };
        } else if (/bilibili\.com/i.test(trimmed)) {
          const bvMatch = trimmed.match(/(BV[a-zA-Z0-9]+)/);
          const avMatch = trimmed.match(/\/video\/av(\d+)/i);
          const pageMatch = trimmed.match(/[?&]p=(\d+)/);
          const page = pageMatch ? pageMatch[1] : "1";
          let embedUrl = trimmed;
          if (bvMatch && bvMatch[1]) {
            embedUrl = `https://player.bilibili.com/player.html?bvid=${bvMatch[1]}&page=${page}&high_quality=1&danmaku=0`;
          } else if (avMatch && avMatch[1]) {
            embedUrl = `https://player.bilibili.com/player.html?aid=${avMatch[1]}&page=${page}&high_quality=1&danmaku=0`;
          }
          nextState = {
            ...prev,
            videoUrl: trimmed,
            videoType: "bilibili",
            videoIdOrSrc: embedUrl,
            currentTime: 0,
            isPlaying: true,
            updatedAt: Date.now(),
          };
        } else {
          nextState = {
            ...prev,
            videoUrl: trimmed,
            videoType: "html5",
            videoIdOrSrc: trimmed,
            currentTime: 0,
            isPlaying: true,
            updatedAt: Date.now(),
          };
        }

        if (
          prev.videoType === nextState.videoType &&
          prev.videoIdOrSrc === nextState.videoIdOrSrc
        ) {
          playerRef.current?.applyRemoteState(nextState, 0, true);
        }
        return nextState;
      });
    },
    [roomId, isHost, controlMode, showNotice]
  );

  const toggleControlMode = useCallback(() => {
    if (!isHost) return;
    const next: ControlMode =
      controlMode === "host-only" ? "everyone" : "host-only";
    socketRef.current?.emit("change_control_mode", {
      roomId,
      controlMode: next,
    });
  }, [isHost, controlMode, roomId]);

  const requestResync = useCallback(() => {
    socketRef.current?.emit("request_sync", { roomId });
    showNotice("Đang đồng bộ lại với phòng...");
  }, [roomId, showNotice]);

  const sendMessage = useCallback(
    (
      text: string,
      videoTime?: number,
      replyTo?: { id: string; sender: string; text: string }
    ) => {
      socketRef.current?.emit("send_message", {
        roomId,
        text,
        videoTime,
        replyTo,
      });
    },
    [roomId]
  );

  const setTyping = useCallback(
    (isTyping: boolean) => {
      socketRef.current?.emit(isTyping ? "typing_start" : "typing_stop", {
        roomId,
      });
    },
    [roomId]
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      socketRef.current?.emit("send_reaction", { roomId, emoji });
    },
    [roomId]
  );

  const submitRoomPassword = useCallback(
    (password: string) => {
      setPasswordError("");
      socketRef.current?.emit("join_room", {
        roomId,
        roomName,
        nickname,
        password,
      });
    },
    [roomId, roomName, nickname]
  );

  const transferHost = useCallback(
    (targetSocketId: string) => {
      if (!isHost) return;
      socketRef.current?.emit("transfer_host", { roomId, targetSocketId });
    },
    [isHost, roomId]
  );

  const kickMember = useCallback(
    (targetSocketId: string, durationMinutes: number) => {
      if (!isHost) return;
      socketRef.current?.emit("kick_member", {
        roomId,
        targetSocketId,
        durationMinutes,
      });
    },
    [isHost, roomId]
  );

  return {
    socket: socketInstance,
    connected,
    passwordRequired,
    passwordError,
    joinError,
    kickedReason,
    roomTitle,
    members,
    isHost,
    controlMode,
    canControl: isHost || controlMode === "everyone",
    videoState,
    messages,
    typingNicknames: Object.values(typingUsers),
    floatingReactions,
    subtitles,
    metrics,
    notice,
    sendSyncAction,
    changeVideo,
    toggleControlMode,
    requestResync,
    sendMessage,
    setTyping,
    sendReaction,
    submitRoomPassword,
    transferHost,
    kickMember,
  };
}
