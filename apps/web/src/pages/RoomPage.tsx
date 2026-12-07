import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Check,
  Copy,
  Link2,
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
  Tv,
  LogOut,
  Hash,
  Home,
  PanelLeft,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  VideoPlayer,
  type VideoPlayerHandle,
} from "../components/VideoPlayer";
import { FloatingReactions } from "../components/FloatingReactions";
import { UserAvatar } from "../components/UserAvatar";
import { VoiceControlBar } from "../components/VoiceControlBar";
import { useWatchParty } from "../hooks/useWatchParty";
import { useVoiceChat } from "../hooks/useVoiceChat";
import { apiUrl } from "../lib/api";
import type { ChatMessage } from "../types/watchParty";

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
    roomTitle,
    members,
    isHost,
    controlMode,
    canControl,
    videoState,
    messages,
    typingNicknames,
    floatingReactions,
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
  const [rightPanel, setRightPanel] = useState<"chat" | "ai">("chat");
  const [showSidebar, setShowSidebar] = useState(false);
  const [messageInput, setMessageInput] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [roomPasswordInput, setRoomPasswordInput] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [summaryProvider, setSummaryProvider] = useState("");
  const [summarizing, setSummarizing] = useState(false);

  const handleSummarize = async () => {
    setSummarizing(true);
    try {
      const res = await fetch(apiUrl(`/api/rooms/${roomId}/summarize`), {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setSummaryText(data.summary);
        setSummaryProvider(data.provider);
      }
    } catch {
      setSummaryText("Không thể kết nối tới server để tóm tắt.");
    } finally {
      setSummarizing(false);
    }
  };

  useEffect(() => {
    if (rightPanel === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, rightPanel]);

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLoadVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoInput.trim()) return;
    changeVideo(videoInput.trim());
    setVideoInput("");
  };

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

  const hosts = members.filter((m) => m.isHost);
  const guests = members.filter((m) => !m.isHost);

  return (
    <div className="h-screen bg-[#22242A] text-[#F3F4F6] flex overflow-hidden">
      {/* 1. Server Rail (#121316) */}
      <nav
        aria-label="Thanh chuyển phòng"
        className="hidden sm:flex w-[72px] bg-[#121316] border-r border-white/[0.06] flex-col items-center py-3.5 gap-2.5 shrink-0"
      >
        <button
          type="button"
          onClick={() => navigate("/")}
          aria-label="Về trang chủ"
          className="w-12 h-12 rounded-full hover:rounded-2xl bg-[#22242A] hover:bg-[#5865F2] border border-white/[0.07] text-[#F3F4F6] flex items-center justify-center transition-all cursor-pointer"
          title="Về trang chủ"
        >
          <Home className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="w-8 h-px bg-white/[0.08] my-1" />

        <div className="relative flex items-center justify-center w-full">
          <span className="absolute left-0 w-1 h-9 bg-[#F3F4F6] rounded-r-full" />
          <div
            className="w-12 h-12 rounded-2xl bg-[#5865F2] text-white font-bold text-xs flex items-center justify-center shadow-lg shadow-[#5865F2]/25 select-none"
            title={roomTitle}
          >
            {roomTitle.slice(0, 2).toUpperCase()}
          </div>
        </div>
      </nav>

      {/* 2. Channel & Member Sidebar (#1B1D21) */}
      <aside
        className={`${
          showSidebar ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
        } lg:static lg:flex w-64 bg-[#1B1D21] border-r border-white/[0.06] flex-col shrink-0`}
      >
        <div className="h-14 px-4 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <h1 className="font-bold text-[15px] text-[#F3F4F6] truncate">
            {roomTitle}
          </h1>
          <button
            type="button"
            onClick={() => setShowSidebar(false)}
            aria-label="Đóng thanh bên"
            className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#A1A7B3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {/* Channels */}
          <div className="space-y-1">
            <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
              Kênh trong phòng
            </div>
            <button
              type="button"
              onClick={() => {
                setRightPanel("chat");
                setShowSidebar(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                rightPanel === "chat"
                  ? "bg-[#2A2D35] text-[#F3F4F6] border border-white/[0.06]"
                  : "text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05]"
              }`}
            >
              <Hash className="w-4 h-4 text-[#818CF8]" aria-hidden="true" />
              xem-chung-chat
            </button>
            <button
              type="button"
              onClick={() => {
                setRightPanel("ai");
                setShowSidebar(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                rightPanel === "ai"
                  ? "bg-[#2A2D35] text-[#F3F4F6] border border-white/[0.06]"
                  : "text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05]"
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
              ai-tom-tat
            </button>
          </div>

          {/* Voice Channel */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
              Kênh thoại
            </div>
            <button
              type="button"
              onClick={inVoice ? leaveVoice : joinVoice}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer border ${
                inVoice
                  ? "bg-[#22C55E]/15 text-[#4ADE80] border-[#22C55E]/25"
                  : "bg-transparent border-transparent text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05]"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Phòng thoại chung</span>
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-black/30 shrink-0">
                {inVoice ? "Rời" : "Vào"}
              </span>
            </button>

            {members
              .filter((m) => m.inVoice)
              .map((m) => {
                const isSelf = m.socketId === socket?.id;
                const peerMutedLocally = Boolean(mutedPeers[m.socketId]);
                const vol = peerMutedLocally
                  ? 0
                  : peerVolumes[m.socketId] ?? 100;
                return (
                  <div
                    key={`voice-${m.socketId}`}
                    className="group ml-3 px-2.5 py-2 text-xs text-[#F3F4F6] rounded-xl bg-[#22242A]/70 border border-white/[0.05] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar name={m.nickname} size="sm" online />
                        <span className="truncate font-medium">
                          {m.nickname}
                          {isSelf ? " (Bạn)" : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isSelf && (
                          <button
                            type="button"
                            aria-label={
                              peerMutedLocally || vol === 0
                                ? `Bỏ tắt âm ${m.nickname}`
                                : `Tắt âm ${m.nickname}`
                            }
                            onClick={() => toggleMutePeer(m.socketId)}
                            className={`p-1 rounded-md transition cursor-pointer ${
                              peerMutedLocally || vol === 0
                                ? "bg-[#EF4444]/20 text-[#FCA5A5]"
                                : "hover:bg-white/10 text-[#A1A7B3]"
                            }`}
                          >
                            {peerMutedLocally || vol === 0 ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {m.isMuted ? (
                          <MicOff className="w-3.5 h-3.5 text-[#EF4444]" />
                        ) : (
                          <Mic className="w-3.5 h-3.5 text-[#22C55E]" />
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
                            setPeerVolume(m.socketId, Number(e.target.value))
                          }
                          className="flex-1 h-1.5 accent-[#5865F2] cursor-pointer"
                        />
                        <span className="w-8 text-right font-mono text-[10px] text-[#A1A7B3]">
                          {vol}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>

          {/* Sync & Control */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
              Đồng bộ & Quyền
            </div>

            <div className="p-3 rounded-xl bg-[#16181C] border border-white/[0.06] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#A1A7B3]">Trạng thái</span>
                <span
                  className={`font-semibold flex items-center gap-1.5 ${
                    connected ? "text-[#4ADE80]" : "text-[#FCA5A5]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connected ? "bg-[#22C55E]" : "bg-[#EF4444]"
                    }`}
                  />
                  {connected ? "Trực tuyến" : "Đang nối..."}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#A1A7B3]">Sync Drift</span>
                <span className="font-mono text-[#F3F4F6]">
                  {metrics.lastDriftMs} ms
                </span>
              </div>

              <div className="pt-1 flex flex-col gap-1.5">
                {isHost && (
                  <button
                    type="button"
                    onClick={toggleControlMode}
                    className="w-full py-2 px-2.5 rounded-lg bg-[#22242A] hover:bg-[#2A2D35] border border-white/[0.07] text-[#F3F4F6] flex items-center justify-center gap-1.5 transition cursor-pointer font-medium"
                  >
                    {controlMode === "host-only" ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                        Chỉ Host điều khiển
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-[#22C55E]" />
                        Mọi người điều khiển
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={requestResync}
                  className="w-full py-2 px-2.5 rounded-lg bg-[#5865F2]/15 hover:bg-[#5865F2]/25 border border-[#5865F2]/30 text-[#818CF8] flex items-center justify-center gap-1.5 transition cursor-pointer font-medium"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Đồng bộ lại video
                </button>
              </div>
            </div>
          </div>

          {/* Member List */}
          <div className="space-y-3">
            {hosts.length > 0 && (
              <div className="space-y-1">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
                  Chủ phòng — {hosts.length}
                </div>
                {hosts.map((m) => (
                  <div
                    key={m.socketId}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-white/[0.04] transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar name={m.nickname} size="sm" online />
                      <span className="text-sm font-medium text-[#F3F4F6] truncate">
                        {m.nickname}
                        {m.nickname === nickname ? " (Bạn)" : ""}
                      </span>
                    </div>
                    <Crown className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
                Thành viên — {guests.length}
              </div>
              {guests.length === 0 ? (
                <p className="px-2 text-xs text-[#6B7280]">
                  Chưa có khách nào vào
                </p>
              ) : (
                guests.map((m) => (
                  <div
                    key={m.socketId}
                    className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.04] transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar name={m.nickname} size="sm" online />
                      <span className="text-sm text-[#D1D5DB] truncate">
                        {m.nickname}
                        {m.nickname === nickname ? " (Bạn)" : ""}
                      </span>
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => transferHost(m.socketId)}
                        className="opacity-85 group-hover:opacity-100 px-2 py-1 rounded-md bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 text-[#FCD34D] text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer shrink-0"
                        title={`Nhường quyền chủ phòng cho ${m.nickname}`}
                      >
                        <Crown className="w-3 h-3" />
                        Nhường
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Voice Controls Strip */}
        <div className="bg-[#16181C] border-t border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-[#A1A7B3]">
            {inVoice ? (
              <span className="text-[#4ADE80]">Voice đã kết nối</span>
            ) : (
              "Điều khiển Voice"
            )}
          </span>
          <VoiceControlBar
            inVoice={inVoice}
            isMuted={isMuted}
            isDeafened={isDeafened}
            audioInputs={audioInputs}
            selectedMicId={selectedMicId}
            voiceMembers={members.filter((m) => m.inVoice)}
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
        </div>

        {/* Bottom User Profile Bar */}
        <div className="h-[58px] bg-[#121316] border-t border-white/[0.06] px-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar name={nickname} size="sm" online />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                {nickname}
              </div>
              <div className="text-[11px] text-[#A1A7B3] truncate">
                {isHost ? "Chủ phòng (Host)" : "Thành viên"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label="Rời phòng"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#EF4444]/15 text-[#A1A7B3] hover:text-[#FCA5A5] transition cursor-pointer shrink-0"
            title="Rời phòng"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* 3. Main Stage + Chat Area (#22242A) */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#22242A]">
        <header className="h-14 px-3 sm:px-5 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowSidebar(true)}
              aria-label="Mở menu phòng"
              className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/[0.06] text-[#A1A7B3] cursor-pointer"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <Tv className="w-4 h-4 text-[#818CF8] shrink-0" aria-hidden="true" />
            <span className="font-bold text-sm text-[#F3F4F6] truncate">
              {roomTitle}
            </span>
            <span className="hidden sm:inline text-xs font-mono px-2 py-0.5 rounded-md bg-[#16181C] border border-white/[0.06] text-[#A1A7B3]">
              #{roomId}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isHost ? (
              <button
                type="button"
                onClick={toggleControlMode}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                  controlMode === "host-only"
                    ? "bg-[#F59E0B]/15 text-[#FCD34D] hover:bg-[#F59E0B]/25 border-[#F59E0B]/30"
                    : "bg-[#22C55E]/15 text-[#4ADE80] hover:bg-[#22C55E]/25 border-[#22C55E]/30"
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
                <span className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[#16181C] border border-white/[0.06] text-[#FCD34D]">
                  <Lock className="w-3 h-3" />
                  Host đang khóa tua
                </span>
              )
            )}

            <span className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[#16181C] border border-white/[0.06] text-[#D1D5DB] font-mono">
              <Activity className="w-3.5 h-3.5 text-[#22C55E]" />
              {metrics.lastDriftMs}ms
            </span>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[#16181C] border border-white/[0.06] text-[#D1D5DB]">
              <Users className="w-3.5 h-3.5 text-[#A1A7B3]" />
              {members.length}
            </span>

            <button
              type="button"
              onClick={inVoice ? toggleMute : joinVoice}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                inVoice
                  ? isMuted
                    ? "bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30"
                    : "bg-[#22C55E]/15 text-[#4ADE80] border-[#22C55E]/30"
                  : "bg-[#2A2D35] hover:bg-[#343842] text-[#F3F4F6] border-white/[0.07]"
              }`}
            >
              {inVoice ? (
                isMuted ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Đang tắt Mic</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Đang nói</span>
                  </>
                )
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Vào Voice</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setRightPanel((p) => (p === "chat" ? "ai" : "chat"))
              }
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                rightPanel === "ai"
                  ? "bg-[#5865F2] text-white border-[#5865F2]"
                  : "bg-[#2A2D35] hover:bg-[#343842] text-[#F3F4F6] border-white/[0.07]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Tóm tắt</span>
            </button>

            <button
              type="button"
              onClick={handleCopyInvite}
              className="min-h-[36px] px-3.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-[#5865F2]/20"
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
              voiceError ? "bg-[#EF4444]" : "bg-[#5865F2]"
            } text-white text-xs text-center py-1.5 px-4 font-semibold shrink-0`}
          >
            {voiceError || notice}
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
              className="w-full max-w-sm bg-[#22242A] border border-white/[0.08] rounded-2xl p-6 shadow-2xl space-y-4 animate-modal-in"
            >
              <div className="flex items-center gap-2 text-[#F3F4F6] font-bold">
                <Lock className="w-5 h-5 text-[#F59E0B]" />
                Phòng yêu cầu mật khẩu
              </div>
              <p className="text-xs text-[#A1A7B3]">
                Nhập mật khẩu để vào phòng{" "}
                <span className="text-[#818CF8] font-mono">#{roomId}</span>.
              </p>
              {passwordError && (
                <div className="p-2.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
                  {passwordError}
                </div>
              )}
              <input
                type="password"
                autoFocus
                value={roomPasswordInput}
                onChange={(e) => setRoomPasswordInput(e.target.value)}
                placeholder="Nhập mật khẩu phòng..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6]"
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#2A2D35] hover:bg-[#343842] text-xs font-semibold text-[#F3F4F6] cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[42px] rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-xs font-semibold text-white cursor-pointer"
                >
                  Vào phòng
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Workspace Split */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Video Stage (#121316) */}
          <section className="flex-1 flex flex-col bg-[#121316] p-3 sm:p-4 gap-3 overflow-y-auto">
            <form onSubmit={handleLoadVideo} className="flex gap-2">
              <div className="relative flex-1">
                <Link2
                  className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2"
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
                  className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl bg-[#1B1D21] border border-white/[0.07] text-xs sm:text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] disabled:opacity-50 transition"
                />
              </div>
              <button
                type="submit"
                disabled={!canControl}
                className="min-h-[42px] px-4 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Video className="w-4 h-4" aria-hidden="true" />
                Phát
              </button>
            </form>

            <div className="relative">
              <VideoPlayer
                ref={playerRef}
                videoState={videoState}
                canControl={canControl}
                onLocalAction={sendSyncAction}
              />
              <FloatingReactions reactions={floatingReactions} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#1B1D21] border border-white/[0.07]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#A1A7B3] mr-1 font-medium">
                  Cảm xúc:
                </span>
                {["🔥", "😂", "❤️", "👏", "😮", "🎉"].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Thả cảm xúc ${emoji}`}
                    onClick={() => sendReaction(emoji)}
                    className="w-9 h-9 rounded-lg bg-[#22242A] hover:bg-[#2A2D35] border border-white/[0.06] flex items-center justify-center text-base transition cursor-pointer active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="text-xs text-[#A1A7B3]">
                Độ lệch TB:{" "}
                <strong className="text-[#4ADE80] font-mono">
                  {metrics.avgDriftMs}ms
                </strong>
              </div>
            </div>
          </section>

          {/* Right Panel: Chat or AI Assistant */}
          <aside className="w-full lg:w-[380px] border-t lg:border-t-0 lg:border-l border-white/[0.06] bg-[#22242A] flex flex-col h-[46vh] lg:h-auto shrink-0">
            {rightPanel === "chat" ? (
              <>
                <div className="flex-1 overflow-y-auto py-3 space-y-0.5">
                  {messages.length === 0 && (
                    <div className="px-5 py-10 text-center space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-[#2A2D35] border border-white/[0.07] flex items-center justify-center mx-auto">
                        <Hash className="w-6 h-6 text-[#818CF8]" />
                      </div>
                      <div className="text-base font-bold text-[#F3F4F6]">
                        Chào mừng đến với #{roomTitle}
                      </div>
                      <p className="text-xs text-[#A1A7B3]">
                        Đây là khởi đầu của cuộc thảo luận. Hãy gửi tin nhắn
                        đầu tiên nhé!
                      </p>
                    </div>
                  )}

                  {messages.map((msg, idx) => {
                    if (msg.type === "system") {
                      return (
                        <div
                          key={msg.id}
                          className="px-4 py-1 text-xs text-[#A1A7B3] flex items-center gap-2"
                        >
                          <span className="text-[#22C55E]">→</span>
                          <span>{msg.text}</span>
                          <span className="text-[10px] text-[#6B7280] font-mono">
                            {formatClockTime(msg.createdAt)}
                          </span>
                        </div>
                      );
                    }

                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const isGrouped =
                      prev &&
                      prev.type === "user" &&
                      prev.sender === msg.sender &&
                      !msg.replyTo &&
                      msg.createdAt - prev.createdAt < 180000;

                    return (
                      <div
                        key={msg.id}
                        className={`group relative px-4 hover:bg-white/[0.03] transition ${
                          isGrouped ? "py-0.5" : "pt-2.5 pb-0.5 mt-1"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setReplyTo(msg)}
                          className="opacity-0 group-hover:opacity-100 absolute right-3 -top-2.5 px-2.5 py-1 rounded-lg bg-[#2A2D35] border border-white/[0.08] shadow-lg text-[11px] text-[#D1D5DB] hover:text-white flex items-center gap-1 transition cursor-pointer z-10"
                        >
                          <Reply className="w-3 h-3" />
                          Trả lời
                        </button>

                        {msg.replyTo && (
                          <div className="flex items-center gap-1.5 ml-4 mb-1 text-xs text-[#A1A7B3]">
                            <div className="w-5 h-2.5 border-l-2 border-t-2 border-white/20 rounded-tl-md shrink-0 mt-1" />
                            <span className="font-semibold text-[#F3F4F6] shrink-0">
                              @{msg.replyTo.sender}
                            </span>
                            <span className="truncate opacity-80">
                              {msg.replyTo.text}
                            </span>
                          </div>
                        )}

                        {isGrouped ? (
                          <div className="flex items-baseline gap-3">
                            <span className="w-9 text-[10px] font-mono text-[#6B7280] opacity-0 group-hover:opacity-100 text-right shrink-0 select-none">
                              {formatClockTime(msg.createdAt)}
                            </span>
                            <p className="text-sm text-[#E5E7EB] break-words leading-relaxed flex-1">
                              {msg.text}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-start gap-3">
                            <UserAvatar name={msg.sender} size="md" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-sm text-[#F3F4F6]">
                                  {msg.sender}
                                </span>
                                {msg.isHost && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#5865F2] text-white">
                                    HOST
                                  </span>
                                )}
                                {typeof msg.videoTime === "number" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleJumpToTimestamp(msg.videoTime!)
                                    }
                                    className="inline-flex items-center gap-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#2A2D35] text-[#818CF8] hover:bg-[#5865F2]/25 transition cursor-pointer"
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    {formatVideoTime(msg.videoTime)}
                                  </button>
                                )}
                                <span className="text-[11px] font-mono text-[#A1A7B3]">
                                  {formatClockTime(msg.createdAt)}
                                </span>
                              </div>
                              <p className="text-sm text-[#E5E7EB] break-words leading-relaxed mt-0.5">
                                {msg.text}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                {typingNicknames.length > 0 && (
                  <div className="px-4 py-1 text-[11px] text-[#D1D5DB] font-medium flex items-center gap-1.5">
                    <span className="inline-flex gap-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#818CF8] animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#818CF8] animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#818CF8] animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span>
                      <strong>{typingNicknames.join(", ")}</strong> đang nhập...
                    </span>
                  </div>
                )}

                {replyTo && (
                  <div className="mx-3 mt-1 px-3 py-2 rounded-t-xl bg-[#2A2D35] border-b border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[#A1A7B3]">
                      Đang trả lời{" "}
                      <strong className="text-[#F3F4F6]">
                        @{replyTo.sender}
                      </strong>
                    </span>
                    <button
                      type="button"
                      aria-label="Hủy trả lời"
                      onClick={() => setReplyTo(null)}
                      className="p-0.5 text-[#A1A7B3] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSendMessage}
                  className={`px-3 pb-3 ${replyTo ? "" : "pt-2"}`}
                >
                  <div
                    className={`flex items-center gap-2 bg-[#16181C] border border-white/[0.08] px-3 py-2 ${
                      replyTo ? "rounded-b-xl" : "rounded-xl"
                    }`}
                  >
                    <input
                      type="text"
                      aria-label="Nhập tin nhắn thảo luận"
                      value={messageInput}
                      onChange={(e) => handleInputChange(e.target.value)}
                      placeholder={`Nhắn tin tới #${roomTitle}`}
                      className="flex-1 bg-transparent text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Gửi tin nhắn"
                      className="w-8 h-8 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white flex items-center justify-center transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="p-4 rounded-2xl bg-[#2A2D35] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-[#F3F4F6] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#818CF8]" />
                      AI Tóm tắt thảo luận
                    </div>
                    {summaryProvider && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#5865F2]/20 text-[#818CF8]">
                        {summaryProvider}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#A1A7B3] leading-relaxed">
                    Tổng hợp nhanh những ý chính mọi người vừa thảo luận bằng
                    Gemini LLM.
                  </p>
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={summarizing}
                    className="w-full min-h-[40px] rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    {summarizing ? "Đang tóm tắt..." : "Tóm tắt cuộc trò chuyện"}
                  </button>
                  {summaryText && (
                    <div className="p-3 rounded-xl bg-[#16181C] border border-white/[0.06] text-xs text-[#E5E7EB] whitespace-pre-line leading-relaxed">
                      {summaryText}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-[#2A2D35] border border-white/[0.07] space-y-3">
                  <div className="text-sm font-bold text-[#F3F4F6] flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-[#22C55E]" />
                    Minh chứng đồng bộ thời gian thực
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#16181C] border border-white/[0.06]">
                      <div className="text-[#A1A7B3] text-[11px]">
                        Sync Drift TB
                      </div>
                      <div className="font-bold font-mono text-[#4ADE80] text-sm mt-0.5">
                        {metrics.avgDriftMs} ms
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#16181C] border border-white/[0.06]">
                      <div className="text-[#A1A7B3] text-[11px]">
                        Số lần đồng bộ
                      </div>
                      <div className="font-bold font-mono text-[#818CF8] text-sm mt-0.5">
                        {metrics.syncCount} lần
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
