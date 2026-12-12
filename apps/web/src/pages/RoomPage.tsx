import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  MessageSquare,
  Send,
  Sparkles,
  Users,
  Video,
  Activity,
  Crown,
  RefreshCw,
  Lock,
  Unlock,
  Reply,
  X,
  Clock,
  BarChart3,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  Subtitles,
  KeyRound,
  UserX,
} from "lucide-react";
import {
  VideoPlayer,
  type VideoPlayerHandle,
} from "../components/VideoPlayer";
import { FloatingReactions } from "../components/FloatingReactions";
import { SubtitleOverlay } from "../components/SubtitleOverlay";
import { SubtitleModal } from "../components/SubtitleModal";
import { AiSettingsModal } from "../components/AiSettingsModal";
import { UserAvatar } from "../components/UserAvatar";
import { VoiceControlBar } from "../components/VoiceControlBar";
import { useWatchParty } from "../hooks/useWatchParty";
import { useVoiceChat } from "../hooks/useVoiceChat";
import { useSubtitleTts } from "../hooks/useSubtitleTts";
import { apiUrl } from "../lib/api";
import {
  getAiHeaders,
  hasAnyCustomKey,
  loadUserAiConfig,
} from "../lib/aiKeys";
import type { ChatMessage, RoomMember } from "../types/watchParty";

function formatClockTime(ts: number) {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d
    .getMinutes()
    .toString()
    .padStart(2, "0")}`;
}

function formatVideoTime(sec: number) {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export default function RoomPage() {
  const { roomId = "default" } = useParams<{ roomId: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const state =
    (location.state as {
      roomName?: string;
      isHost?: boolean;
      password?: string;
    }) || {};

  const nickname = useMemo(() => {
    const saved = localStorage.getItem("wp_nickname");
    if (saved) return saved;
    const randomName = `Guest_${Math.floor(100 + Math.random() * 900)}`;
    localStorage.setItem("wp_nickname", randomName);
    return randomName;
  }, []);

  const playerRef = useRef<VideoPlayerHandle | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingLocalRef = useRef(false);

  const {
    socket,
    connected,
    passwordRequired,
    passwordError,
    joinError,
    kickedReason,
    roomTitle,
    members,
    isHost,
    controlMode,
    canControl,
    videoState,
    messages,
    typingNicknames,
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
  } = useWatchParty({
    roomId,
    roomName: state.roomName,
    nickname,
    initialPassword: state.password,
    playerRef,
  });

  const {
    inVoice,
    isMuted,
    isDeafened,
    mutedPeers,
    peerVolumes,
    audioInputs,
    selectedMicId,
    voiceError,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    toggleMutePeer,
    setPeerVolume,
    switchMicrophone,
  } = useVoiceChat(socket, roomId);

  const [copied, setCopied] = useState(false);
  const [videoInput, setVideoInput] = useState("");
  const [activeTab, setActiveTab] = useState<"chat" | "audience" | "ai">(
    "chat"
  );
  const [messageInput, setMessageInput] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [roomPasswordInput, setRoomPasswordInput] = useState("");
  const [confirmTransferTarget, setConfirmTransferTarget] =
    useState<RoomMember | null>(null);
  const [kickTarget, setKickTarget] = useState<RoomMember | null>(null);
  const [kickDurationMinutes, setKickDurationMinutes] = useState(5);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const [summaryText, setSummaryText] = useState("");
  const [summaryProvider, setSummaryProvider] = useState("");
  const [summarizing, setSummarizing] = useState(false);

  // AI Subtitle State
  const [subtitleEnabled, setSubtitleEnabled] = useState(true);
  const [bilingual, setBilingual] = useState(true);
  const [targetLang, setTargetLang] = useState("vi");
  const [subtitleModalOpen, setSubtitleModalOpen] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [hasCustomKey, setHasCustomKey] = useState(() =>
    hasAnyCustomKey(loadUserAiConfig())
  );
  const [playerCurrentTime, setPlayerCurrentTime] = useState(0);
  const [playerIsPlaying, setPlayerIsPlaying] = useState(false);

  // Sync subtitle timer (100ms when AI dubbing is active for tight lip/cue sync, 250ms otherwise)
  useEffect(() => {
    if (!subtitleEnabled || subtitles.length === 0) return;
    const stepMs = ttsEnabled ? 100 : 250;
    const timer = window.setInterval(() => {
      if (videoState.videoType === "bilibili") {
        setPlayerCurrentTime((t) =>
          videoState.isPlaying ? t + stepMs / 1000 : t
        );
        setPlayerIsPlaying(videoState.isPlaying);
      } else {
        const cur = playerRef.current?.getCurrentTime() ?? 0;
        const playing = playerRef.current?.getIsPlaying() ?? videoState.isPlaying;
        setPlayerCurrentTime(cur);
        setPlayerIsPlaying(playing);
      }
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [subtitleEnabled, subtitles.length, ttsEnabled, videoState.videoType, videoState.isPlaying]);

  // AI Dubbing (TTS) — stops immediately on pause & ducks original video audio
  useSubtitleTts({
    enabled: ttsEnabled && subtitleEnabled,
    isPlaying:
      videoState.videoType === "bilibili"
        ? videoState.isPlaying
        : videoState.isPlaying && playerIsPlaying,
    cues: subtitles,
    currentTime: playerCurrentTime,
    targetLang,
    rate: 1.15,
  });

  const handleSummarize = async () => {
    setSummarizing(true);
    try {
      const res = await fetch(apiUrl(`/api/rooms/${roomId}/summarize`), {
        method: "POST",
        headers: {
          ...getAiHeaders(),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSummaryText(data.summary);
        setSummaryProvider(data.provider);
      } else {
        setSummaryText(
          data.error || `Server trả lỗi (${res.status}) khi tóm tắt.`
        );
      }
    } catch {
      setSummaryText("Không thể kết nối tới server để tóm tắt.");
    } finally {
      setSummarizing(false);
    }
  };

  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const mentionMatch = useMemo(() => {
    const m = messageInput.match(/(?:^|\s)@([^@\n]{0,30})$/);
    return m ? m[1] : null;
  }, [messageInput]);

  const mentionSuggestions = useMemo(() => {
    if (mentionMatch === null) return [];
    const q = mentionMatch.toLowerCase();
    const myNick = nickname.trim().toLowerCase();
    return members
      .filter(
        (m) =>
          m.socketId !== socket?.id &&
          m.nickname.trim().toLowerCase() !== myNick &&
          m.nickname.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [mentionMatch, members, nickname, socket]);

  const allKnownNicknames = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.nickname.trim()) set.add(m.nickname.trim());
    }
    for (const msg of messages) {
      if (msg.type === "user" && msg.sender.trim()) set.add(msg.sender.trim());
    }
    return Array.from(set).sort((a, b) => b.length - a.length);
  }, [members, messages]);

  const handleSelectMention = (targetNick: string) => {
    setMessageInput((prev) =>
      prev.replace(/(^|\s)@([^@\n]{0,30})$/, `$1@${targetNick} `)
    );
    window.setTimeout(() => chatInputRef.current?.focus(), 0);
  };

  const renderMessageText = (text: string, senderName: string) => {
    const targets = allKnownNicknames.filter(
      (n) => n.toLowerCase() !== senderName.trim().toLowerCase()
    );
    if (targets.length === 0) return text;
    const escaped = targets.map((n) =>
      n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    );
    const regex = new RegExp(
      `(@(?:${escaped.join("|")}))(?=$|\\s|[.,!?;:])`,
      "gi"
    );
    const parts = text.split(regex);
    return parts.map((part, idx) =>
      idx % 2 === 1 ? (
        <span
          key={idx}
          className="px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold"
        >
          {part}
        </span>
      ) : (
        <span key={idx}>{part}</span>
      )
    );
  };

  const handleLoadVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoInput.trim()) return;
    changeVideo(videoInput.trim());
  };

  useEffect(() => {
    const isDefaultVideo =
      videoState.videoUrl === "https://www.youtube.com/watch?v=jfKfPfyJRdk";
    if (videoState.videoUrl && !isDefaultVideo) {
      setVideoInput(videoState.videoUrl);
    }
  }, [videoState.videoUrl]);

  const handleInputChange = (val: string) => {
    setMessageInput(val);
    if (!isTypingLocalRef.current && val.trim().length > 0) {
      isTypingLocalRef.current = true;
      setTyping(true);
    }
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      if (isTypingLocalRef.current) {
        isTypingLocalRef.current = false;
        setTyping(false);
      }
    }, 1500);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = messageInput.trim();
    if (!text) return;

    const currentVideoTime = playerRef.current?.getCurrentTime();
    sendMessage(
      text,
      typeof currentVideoTime === "number"
        ? Math.floor(currentVideoTime)
        : undefined,
      replyTo
        ? { id: replyTo.id, sender: replyTo.sender, text: replyTo.text }
        : undefined
    );

    setMessageInput("");
    setReplyTo(null);
    if (isTypingLocalRef.current) {
      isTypingLocalRef.current = false;
      setTyping(false);
    }
  };

  const handleJumpToTimestamp = (sec: number) => {
    if (!canControl) return;
    sendSyncAction("seek", sec, playerRef.current?.getPlaybackRate());
  };

  const voiceMembers = members.filter((m) => m.inVoice);

  return (
    <div className="h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col overflow-hidden">
      {/* Top Cinema Bar */}
      <header className="h-14 px-3 sm:px-5 bg-[#111114] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label="Rời phòng về trang chủ"
            className="w-9 h-9 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-white/[0.07] flex items-center justify-center text-[#D4D4D8] hover:text-white transition cursor-pointer shrink-0"
            title="Rời phòng"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="font-bold text-sm sm:text-base text-[#FAFAFA] truncate">
              {roomTitle}
            </h1>
            <span className="hidden sm:inline text-xs font-mono px-2 py-0.5 rounded-md bg-[#18181B] border border-white/[0.07] text-[#A1A1AA] shrink-0">
              #{roomId}
            </span>
            {isHost && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25 shrink-0">
                <Crown className="w-3 h-3" />
                Chủ phòng
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Host Lock Control */}
          {isHost ? (
            <button
              type="button"
              onClick={toggleControlMode}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                controlMode === "host-only"
                  ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border-emerald-500/30"
              }`}
              title="Bật/tắt khóa quyền tua & đổi video của khách"
            >
              {controlMode === "host-only" ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Đang khóa khách</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Đang mở quyền</span>
                </>
              )}
            </button>
          ) : (
            controlMode === "host-only" && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl bg-[#18181B] border border-white/[0.07] text-amber-300">
                <Lock className="w-3 h-3" />
                Host đang khóa tua
              </span>
            )
          )}

          {/* Sync Status + Resync */}
          <button
            type="button"
            onClick={requestResync}
            className="min-h-[36px] px-3 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-white/[0.08] text-xs font-medium text-[#D4D4D8] flex items-center gap-1.5 transition cursor-pointer"
            title={`Đồng bộ lại video (Độ lệch: ${metrics.lastDriftMs}ms)`}
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline font-mono">
              {connected ? `${metrics.lastDriftMs}ms` : "..."}
            </span>
          </button>

          {/* Invite */}
          <button
            type="button"
            onClick={handleCopyInvite}
            className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-rose-500/20"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Đã chép
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Mời bạn
              </>
            )}
          </button>
        </div>
      </header>

      {/* Toast Notice */}
      {(notice || voiceError) && (
        <div
          className={`${
            voiceError ? "bg-rose-600" : "bg-[#27272A] border-b border-white/10"
          } text-white text-xs text-center py-1.5 px-4 font-semibold shrink-0`}
        >
          {voiceError || notice}
        </div>
      )}

      {/* Kicked / Join Error Screen */}
      {(joinError || kickedReason) && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[400px] bg-[#18181B] border border-rose-500/30 rounded-2xl p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <UserX className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#FAFAFA]">
              {kickedReason
                ? "Bạn đã bị mời khỏi phòng"
                : "Không thể tham gia phòng"}
            </h3>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {kickedReason || joinError}
            </p>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition cursor-pointer"
            >
              Quay lại trang chủ
            </button>
          </div>
        </div>
      )}

      {/* Room Password Prompt */}
      {passwordRequired && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (roomPasswordInput.trim()) {
                submitRoomPassword(roomPasswordInput.trim());
              }
            }}
            className="w-full max-w-sm bg-[#18181B] border border-white/[0.08] rounded-2xl p-6 shadow-2xl space-y-4 animate-modal-in"
          >
            <div className="flex items-center gap-2 text-[#FAFAFA] font-bold">
              <Lock className="w-5 h-5 text-amber-400" />
              Phòng yêu cầu mật khẩu
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Nhập mật khẩu để vào phòng{" "}
              <span className="text-rose-400 font-mono">#{roomId}</span>.
            </p>
            {passwordError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {passwordError}
              </div>
            )}
            <input
              type="password"
              autoFocus
              value={roomPasswordInput}
              onChange={(e) => setRoomPasswordInput(e.target.value)}
              placeholder="Nhập mật khẩu phòng..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-sm text-[#FAFAFA]"
            />
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => navigate("/")}
                className="flex-1 min-h-[42px] rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-xs font-semibold text-[#FAFAFA] cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Vào phòng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Theater Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Theater Stage + Cinema Dock */}
        <section className="flex-1 flex flex-col bg-[#09090B] p-3 sm:p-4 gap-3 overflow-y-auto">
          {/* Video URL Bar */}
          <form onSubmit={handleLoadVideo} className="flex gap-2">
            <div className="relative flex-1">
              <Link2
                className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Đường dẫn video"
                value={videoInput}
                onChange={(e) => setVideoInput(e.target.value)}
                disabled={!canControl}
                placeholder={
                  canControl
                    ? "Dán link YouTube, Bilibili (.com / .tv/vi) hoặc .mp4..."
                    : "Host đã khóa quyền đổi video & tua..."
                }
                className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-[#111114] border border-white/[0.08] text-xs sm:text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500 disabled:opacity-50 transition"
              />
              {videoInput && canControl && (
                <button
                  type="button"
                  onClick={() => setVideoInput("")}
                  aria-label="Xóa đường dẫn video"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.08] transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={!canControl}
              className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <Video className="w-4 h-4" aria-hidden="true" />
              Phát
            </button>
          </form>

          {/* Synced Video Frame */}
          <div className="relative">
            <VideoPlayer
              ref={playerRef}
              videoState={videoState}
              canControl={canControl}
              duckAudio={
                ttsEnabled &&
                subtitleEnabled &&
                videoState.isPlaying &&
                subtitles.length > 0
              }
              onLocalAction={sendSyncAction}
            />
            <FloatingReactions reactions={floatingReactions} />
            <SubtitleOverlay
              enabled={subtitleEnabled}
              bilingual={bilingual}
              cues={subtitles}
              currentTime={playerCurrentTime}
            />
          </div>

          {/* Cinema Control & Voice Lounge Dock */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#111114] border border-white/[0.08]">
            {/* Left: Quick Reactions + Sync Metric */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#A1A1AA] font-medium mr-1">
                Cảm xúc:
              </span>
              {["🔥", "😂", "❤️", "👏", "😮", "🎉"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Thả cảm xúc ${emoji}`}
                  onClick={() => sendReaction(emoji)}
                  className="w-9 h-9 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-white/[0.07] flex items-center justify-center text-base transition cursor-pointer active:scale-90"
                >
                  {emoji}
                </button>
              ))}
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] ml-2 pl-3 border-l border-white/[0.08]">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                Drift TB:{" "}
                <strong className="font-mono text-emerald-400">
                  {metrics.avgDriftMs}ms
                </strong>
              </span>
            </div>

            {/* Right: Subtitle AI + Voice Lounge Controls */}
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setSubtitleModalOpen(true)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                  subtitleEnabled && subtitles.length > 0
                    ? "bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25"
                    : "bg-[#18181B] hover:bg-[#27272A] text-[#D4D4D8] border-white/[0.08]"
                }`}
                title="Phụ đề dịch bằng AI riêng của web (YouTube, Bilibili, MP4)"
              >
                <Subtitles className="w-4 h-4" />
                <span>Phụ đề AI</span>
                {subtitles.length > 0 && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-black/35">
                    {subtitles.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setTtsEnabled((t) => !t)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                  ttsEnabled
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                    : "bg-[#18181B] hover:bg-[#27272A] text-[#D4D4D8] border-white/[0.08]"
                }`}
                title="Bật/tắt Lồng tiếng AI đọc phụ đề"
              >
                {ttsEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">Lồng tiếng AI</span>
              </button>

              <VoiceControlBar
                inVoice={inVoice}
                isMuted={isMuted}
                isDeafened={isDeafened}
                audioInputs={audioInputs}
                selectedMicId={selectedMicId}
                voiceMembers={voiceMembers}
                selfSocketId={socket?.id}
                mutedPeers={mutedPeers}
                peerVolumes={peerVolumes}
                onJoinVoice={joinVoice}
                onLeaveVoice={leaveVoice}
                onToggleMute={toggleMute}
                onToggleDeafen={toggleDeafen}
                onToggleMutePeer={toggleMutePeer}
                onSetPeerVolume={setPeerVolume}
                onSwitchMic={switchMicrophone}
              />

              {inVoice ? (
                <button
                  type="button"
                  onClick={leaveVoice}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Rời Voice
                </button>
              ) : (
                <button
                  type="button"
                  onClick={joinVoice}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-emerald-500/20"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Vào Voice ({voiceMembers.length})
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right: Tabbed Community Panel */}
        <aside className="w-full lg:w-[390px] border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#111114] flex flex-col h-[48vh] lg:h-auto shrink-0">
          {/* Segmented Tabs */}
          <div className="p-2.5 border-b border-white/[0.07]">
            <div className="grid grid-cols-3 p-1 rounded-xl bg-[#09090B] border border-white/[0.06] gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  activeTab === "chat"
                    ? "bg-[#27272A] text-[#FAFAFA] shadow-sm"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Thảo luận
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("audience")}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  activeTab === "audience"
                    ? "bg-[#27272A] text-[#FAFAFA] shadow-sm"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Khán giả ({members.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("ai")}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  activeTab === "ai"
                    ? "bg-[#27272A] text-[#FAFAFA] shadow-sm"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                AI Trợ lý
              </button>
            </div>
          </div>

          {/* Tab 1: Chat */}
          {activeTab === "chat" && (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                {messages.length === 0 && (
                  <div className="py-12 text-center space-y-2">
                    <div className="w-11 h-11 rounded-2xl bg-[#18181B] border border-white/[0.08] flex items-center justify-center mx-auto">
                      <MessageSquare className="w-5 h-5 text-rose-400" />
                    </div>
                    <p className="text-sm font-semibold text-[#FAFAFA]">
                      Chưa có bình luận nào
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      Gửi tin nhắn đầu tiên để bắt đầu thảo luận cùng phòng!
                    </p>
                  </div>
                )}

                {messages.map((msg) =>
                  msg.type === "system" ? (
                    <div
                      key={msg.id}
                      className="text-center text-[11px] text-[#A1A1AA] py-1"
                    >
                      <span className="px-3 py-1 rounded-full bg-[#18181B] border border-white/[0.06]">
                        {msg.text}
                      </span>
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className="group p-3 rounded-2xl bg-[#18181B] border border-white/[0.06] hover:border-white/[0.12] space-y-1.5 transition"
                    >
                      {msg.replyTo && (
                        <div className="text-[11px] text-[#A1A1AA] border-l-2 border-rose-500/70 pl-2.5 py-0.5 bg-[#09090B]/50 rounded-r truncate">
                          <span className="font-semibold text-rose-300">
                            @{msg.replyTo.sender}:{" "}
                          </span>
                          {msg.replyTo.text}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar name={msg.sender} size="sm" />
                          <span className="font-semibold text-xs text-[#FAFAFA] truncate">
                            {msg.sender}
                          </span>
                          {msg.isHost && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              HOST
                            </span>
                          )}
                          {typeof msg.videoTime === "number" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleJumpToTimestamp(msg.videoTime!)
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {formatVideoTime(msg.videoTime)}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label="Trả lời tin nhắn"
                            onClick={() => setReplyTo(msg)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-white/10 text-[#A1A1AA] hover:text-white transition cursor-pointer"
                            title="Trả lời"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[10px] font-mono text-[#71717A]">
                            {formatClockTime(msg.createdAt)}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-[#E4E4E7] break-words leading-relaxed pl-10">
                        {renderMessageText(msg.text, msg.sender)}
                      </p>
                    </div>
                  )
                )}
                <div ref={chatEndRef} />
              </div>

              {typingNicknames.length > 0 && (
                <div className="px-4 py-1 text-[11px] text-[#A1A1AA] italic">
                  {typingNicknames.join(", ")} đang nhập...
                </div>
              )}

              {replyTo && (
                <div className="mx-3 mt-1 px-3 py-2 rounded-t-xl bg-[#18181B] border border-b-0 border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-[#A1A1AA]">
                    Trả lời{" "}
                    <strong className="text-rose-300">@{replyTo.sender}</strong>
                  </span>
                  <button
                    type="button"
                    aria-label="Hủy trả lời"
                    onClick={() => setReplyTo(null)}
                    className="p-0.5 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form
                onSubmit={handleSendMessage}
                className={`relative p-3 border-t border-white/[0.07] ${
                  replyTo ? "pt-0 border-t-0" : ""
                }`}
              >
                {mentionSuggestions.length > 0 && (
                  <div className="absolute left-3 right-3 bottom-full mb-1.5 rounded-xl bg-[#18181B] border border-white/[0.12] shadow-2xl overflow-hidden z-20">
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA] border-b border-white/[0.06]">
                      Tag thành viên (@)
                    </div>
                    {mentionSuggestions.map((m) => (
                      <button
                        key={m.socketId}
                        type="button"
                        onClick={() => handleSelectMention(m.nickname)}
                        className="w-full px-3 py-2 flex items-center justify-between text-left text-xs text-[#FAFAFA] hover:bg-rose-500/15 transition cursor-pointer"
                      >
                        <span className="font-medium flex items-center gap-2">
                          <span className="text-rose-400">@</span>
                          {m.nickname}
                        </span>
                        {m.isHost && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                            Host
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={`flex items-center gap-2 bg-[#18181B] border border-white/[0.08] px-3 py-2 ${
                    replyTo ? "rounded-b-xl" : "rounded-xl"
                  }`}
                >
                  <input
                    ref={chatInputRef}
                    type="text"
                    aria-label="Nhập tin nhắn thảo luận"
                    value={messageInput}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Tab" && mentionSuggestions.length > 0) {
                        e.preventDefault();
                        handleSelectMention(mentionSuggestions[0].nickname);
                      }
                    }}
                    placeholder="Nhắn tin thảo luận (gõ @ để tag)..."
                    className="flex-1 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Gửi tin nhắn"
                    className="w-9 h-9 rounded-lg bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Tab 2: Audience & Voice Volume Controls */}
          {activeTab === "audience" && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
              {/* Voice Lounge Participants */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  <span>Đang nói chuyện ({voiceMembers.length})</span>
                  {inVoice && (
                    <span className="text-emerald-400">Đã kết nối</span>
                  )}
                </div>

                {voiceMembers.length === 0 ? (
                  <div className="p-3 rounded-xl bg-[#18181B] border border-white/[0.06] text-xs text-[#A1A1AA]">
                    Chưa có ai trong kênh thoại. Bấm <strong>Vào Voice</strong>{" "}
                    dưới video để nói chuyện!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {voiceMembers.map((m) => {
                      const isSelf = m.socketId === socket?.id;
                      const peerMuted = Boolean(mutedPeers[m.socketId]);
                      const vol = peerMuted
                        ? 0
                        : peerVolumes[m.socketId] ?? 100;
                      return (
                        <div
                          key={`v-${m.socketId}`}
                          className="p-3 rounded-xl bg-[#18181B] border border-white/[0.07] space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar name={m.nickname} size="sm" online />
                              <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                                {m.nickname}
                                {isSelf ? " (Bạn)" : ""}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {!isSelf && (
                                <button
                                  type="button"
                                  aria-label={`Tắt hoặc bật âm ${m.nickname}`}
                                  onClick={() => toggleMutePeer(m.socketId)}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    peerMuted || vol === 0
                                      ? "bg-rose-500/20 text-rose-400"
                                      : "bg-white/[0.05] hover:bg-white/10 text-[#D4D4D8]"
                                  }`}
                                >
                                  {peerMuted || vol === 0 ? (
                                    <VolumeX className="w-3.5 h-3.5" />
                                  ) : (
                                    <Volume2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {m.isMuted ? (
                                <MicOff className="w-3.5 h-3.5 text-rose-400" />
                              ) : (
                                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                            </div>
                          </div>

                          {!isSelf && (
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={100}
                                aria-label={`Âm lượng của ${m.nickname}`}
                                value={vol}
                                onChange={(e) =>
                                  setPeerVolume(
                                    m.socketId,
                                    Number(e.target.value)
                                  )
                                }
                                className="flex-1 h-1.5 accent-rose-500 cursor-pointer"
                              />
                              <span className="w-8 text-right font-mono text-[10px] text-[#A1A1AA]">
                                {vol}%
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* All Viewers */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Tất cả khán giả ({members.length})
                </div>
                <div className="space-y-2">
                  {members.map((m) => (
                    <div
                      key={m.socketId}
                      className="p-2.5 rounded-xl bg-[#18181B] border border-white/[0.07] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar name={m.nickname} size="sm" online />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                            {m.nickname}
                            {m.nickname === nickname ? " (Bạn)" : ""}
                          </div>
                          <div className="text-[11px] text-emerald-400">
                            Đang xem
                          </div>
                        </div>
                      </div>

                      {m.isHost ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                          <Crown className="w-3 h-3" />
                          Host
                        </span>
                      ) : (
                        isHost && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmTransferTarget(m)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
                              title={`Nhường quyền chủ phòng cho ${m.nickname}`}
                            >
                              <Crown className="w-3 h-3" />
                              Nhường Host
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setKickDurationMinutes(5);
                                setKickTarget(m);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
                              title={`Mời ${m.nickname} ra khỏi phòng`}
                            >
                              <UserX className="w-3 h-3" />
                              Kick
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: AI Assistant */}
          {activeTab === "ai" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* BYOK & Model Settings Card (Host only) */}
              <div className="p-4 rounded-2xl bg-[#18181B] border border-white/[0.08] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FAFAFA] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    API Key & Model AI
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] truncate mt-0.5">
                    {!isHost
                      ? "Chỉ chủ phòng mới được chỉnh sửa API Key"
                      : hasCustomKey
                      ? "Đang ưu tiên dùng Key cá nhân của bạn"
                      : "Đang dùng Key mặc định (Gemini / Groq / OpenRouter)"}
                  </p>
                </div>
                {isHost ? (
                  <button
                    type="button"
                    onClick={() => setAiSettingsOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] text-xs font-semibold text-[#FAFAFA] shrink-0 cursor-pointer"
                  >
                    Cài đặt
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#09090B] border border-white/[0.06] text-[11px] text-[#A1A1AA] shrink-0">
                    <Lock className="w-3 h-3 text-amber-400" />
                    Chỉ Host
                  </span>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#18181B] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-[#FAFAFA] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-rose-400" />
                    AI Tóm tắt thảo luận
                  </div>
                  {summaryProvider && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300">
                      {summaryProvider}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Tổng hợp nhanh những ý chính nhóm vừa thảo luận bằng Gemini
                  LLM cho người mới vào phòng.
                </p>
                <button
                  type="button"
                  onClick={handleSummarize}
                  disabled={summarizing}
                  className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                >
                  {summarizing ? "Đang tóm tắt..." : "Tóm tắt cuộc trò chuyện"}
                </button>
                {summaryText && (
                  <div className="p-3 rounded-xl bg-[#09090B] border border-white/[0.07] text-xs text-[#E4E4E7] whitespace-pre-line leading-relaxed">
                    {summaryText}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#18181B] border border-white/[0.08] space-y-3">
                <div className="text-sm font-bold text-[#FAFAFA] flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  Minh chứng đồng bộ thời gian thực
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#09090B] border border-white/[0.07]">
                    <div className="text-[#A1A1AA] text-[11px]">
                      Sync Drift TB
                    </div>
                    <div className="font-bold font-mono text-emerald-400 text-sm mt-0.5">
                      {metrics.avgDriftMs} ms
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#09090B] border border-white/[0.07]">
                    <div className="text-[#A1A1AA] text-[11px]">
                      Số lần đồng bộ
                    </div>
                    <div className="font-bold font-mono text-rose-400 text-sm mt-0.5">
                      {metrics.syncCount} lần
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      <SubtitleModal
        isOpen={subtitleModalOpen}
        onClose={() => setSubtitleModalOpen(false)}
        roomId={roomId}
        videoType={videoState.videoType}
        subtitleEnabled={subtitleEnabled}
        bilingual={bilingual}
        targetLang={targetLang}
        cueCount={subtitles.length}
        onToggleEnabled={() => setSubtitleEnabled((s) => !s)}
        onToggleBilingual={() => setBilingual((b) => !b)}
        onChangeTargetLang={setTargetLang}
      />

      <AiSettingsModal
        isOpen={isHost && aiSettingsOpen}
        onClose={() => setAiSettingsOpen(false)}
        onSaved={() => setHasCustomKey(hasAnyCustomKey(loadUserAiConfig()))}
      />

      {/* Confirm Transfer Host Modal */}
      {confirmTransferTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[380px] bg-[#18181B] border border-white/[0.1] rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#FAFAFA]">
                  Xác nhận nhường quyền Host
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  Bạn sẽ trở thành thành viên thường.
                </p>
              </div>
            </div>
            <p className="text-xs text-[#D4D4D8] leading-relaxed">
              Bạn có chắc chắn muốn nhường quyền chủ phòng cho{" "}
              <strong className="text-amber-300">
                {confirmTransferTarget.nickname}
              </strong>
              ?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTransferTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-xs font-semibold text-[#D4D4D8] transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  transferHost(confirmTransferTarget.socketId);
                  setConfirmTransferTarget(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white transition cursor-pointer"
              >
                Xác nhận nhường Host
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kick Member Modal with Host-configured Ban Duration */}
      {kickTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[400px] bg-[#18181B] border border-white/[0.1] rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#FAFAFA]">
                  Mời {kickTarget.nickname} khỏi phòng
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  Chọn thời gian khóa trước khi người này có thể vào lại.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 5, 15, 30, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setKickDurationMinutes(mins)}
                    className={`py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      kickDurationMinutes === mins
                        ? "bg-rose-500/20 border-rose-500/50 text-rose-300"
                        : "bg-[#09090B] border-white/[0.08] text-[#A1A1AA] hover:border-white/[0.2]"
                    }`}
                  >
                    {mins}p
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="kick-duration-input"
                  className="text-xs text-[#A1A1AA] shrink-0"
                >
                  Tùy chỉnh (phút):
                </label>
                <input
                  id="kick-duration-input"
                  type="number"
                  min={1}
                  max={1440}
                  value={kickDurationMinutes}
                  onChange={(e) =>
                    setKickDurationMinutes(
                      Math.max(1, Math.min(1440, Number(e.target.value) || 1))
                    )
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setKickTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-xs font-semibold text-[#D4D4D8] transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  kickMember(kickTarget.socketId, kickDurationMinutes);
                  setKickTarget(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition cursor-pointer"
              >
                Xác nhận Kick ({kickDurationMinutes} phút)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
