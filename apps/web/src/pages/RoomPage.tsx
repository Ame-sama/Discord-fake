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
    <div className="h-screen bg-[#313338] text-[#DBDEE1] flex overflow-hidden">
      {/* 1. Discord Server Rail (Desktop) */}
      <nav className="hidden sm:flex w-[68px] bg-[#1E1F22] flex-col items-center py-3 gap-2 shrink-0">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="w-12 h-12 rounded-full hover:rounded-[16px] bg-[#313338] hover:bg-[#5865F2] text-[#DBDEE1] hover:text-white flex items-center justify-center transition-all cursor-pointer"
          title="Về trang chủ"
        >
          <Home className="w-5 h-5" />
        </button>

        <div className="w-8 h-[2px] bg-[#35363C] rounded-full my-1" />

        {/* Current Active Room */}
        <div className="relative flex items-center justify-center w-full">
          <span className="absolute left-0 w-1 h-10 bg-white rounded-r-full" />
          <div
            className="w-12 h-12 rounded-[16px] bg-[#5865F2] text-white font-bold text-sm flex items-center justify-center shadow-md select-none"
            title={roomTitle}
          >
            {roomTitle.slice(0, 2).toUpperCase()}
          </div>
        </div>
      </nav>

      {/* 2. Discord Channel & Member Sidebar */}
      <aside
        className={`${
          showSidebar ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
        } lg:static lg:flex w-60 bg-[#2B2D31] flex-col shrink-0 border-r border-[#1F2023]`}
      >
        {/* Room Header */}
        <div className="h-12 px-4 border-b border-[#1F2023] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="font-bold text-[15px] text-[#F2F3F5] truncate">
              {roomTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setShowSidebar(false)}
            className="lg:hidden p-1 text-[#949BA4] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Channels & Controls */}
        <div className="flex-1 overflow-y-auto p-2 space-y-5">
          {/* Channels */}
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
              Kênh trong phòng
            </div>
            <button
              type="button"
              onClick={() => {
                setRightPanel("chat");
                setShowSidebar(false);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-sm font-medium transition cursor-pointer ${
                rightPanel === "chat"
                  ? "bg-[#404249] text-[#F2F3F5]"
                  : "text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C]"
              }`}
            >
              <Hash className="w-4 h-4 text-[#80848E]" />
              xem-chung-chat
            </button>
            <button
              type="button"
              onClick={() => {
                setRightPanel("ai");
                setShowSidebar(false);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-sm font-medium transition cursor-pointer ${
                rightPanel === "ai"
                  ? "bg-[#404249] text-[#F2F3F5]"
                  : "text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C]"
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#949CF7]" />
              ai-tom-tat
            </button>
          </div>

          {/* Voice Channel (Discord Style) */}
          <div className="space-y-1">
            <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
              Kênh thoại
            </div>
            <button
              type="button"
              onClick={inVoice ? leaveVoice : joinVoice}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-sm font-medium transition cursor-pointer ${
                inVoice
                  ? "bg-[#23A55A]/20 text-[#6CE09A]"
                  : "text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C]"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <Volume2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Phòng thoại chung</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/25 shrink-0">
                {inVoice ? "Rời" : "Vào"}
              </span>
            </button>

            {/* Voice Participants */}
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
                    className="group pl-6 pr-2 py-1.5 text-xs text-[#DBDEE1] rounded hover:bg-[#35373C] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar name={m.nickname} size="sm" online />
                        <span className="truncate">
                          {m.nickname}
                          {isSelf ? " (Bạn)" : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => toggleMutePeer(m.socketId)}
                            className={`p-1 rounded transition cursor-pointer ${
                              peerMutedLocally || vol === 0
                                ? "bg-[#DA373C]/20 text-[#FA777C]"
                                : "opacity-75 group-hover:opacity-100 hover:bg-white/10 text-[#B5BAC1]"
                            }`}
                            title={
                              peerMutedLocally || vol === 0
                                ? `Bỏ tắt âm ${m.nickname}`
                                : `Tắt âm ${m.nickname}`
                            }
                          >
                            {peerMutedLocally || vol === 0 ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {m.isMuted ? (
                          <MicOff className="w-3.5 h-3.5 text-[#FA777C]" />
                        ) : (
                          <Mic className="w-3.5 h-3.5 text-[#23A55A]" />
                        )}
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex items-center gap-2 pl-1">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={vol}
                          onChange={(e) =>
                            setPeerVolume(m.socketId, Number(e.target.value))
                          }
                          className="flex-1 h-1 accent-[#5865F2] cursor-pointer"
                          title={`Âm lượng của ${m.nickname}: ${vol}%`}
                        />
                        <span className="w-7 text-right font-mono text-[10px] text-[#949BA4]">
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
            <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
              Đồng bộ & Quyền
            </div>

            <div className="mx-1 p-2.5 rounded-lg bg-[#232428] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#949BA4]">Trạng thái</span>
                <span
                  className={`font-medium flex items-center gap-1 ${
                    connected ? "text-[#23A55A]" : "text-[#FA777C]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connected ? "bg-[#23A55A]" : "bg-[#FA777C]"
                    }`}
                  />
                  {connected ? "Trực tuyến" : "Đang nối..."}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#949BA4]">Sync Drift</span>
                <span className="font-mono text-[#DBDEE1]">
                  {metrics.lastDriftMs} ms
                </span>
              </div>

              <div className="pt-1 flex flex-col gap-1.5">
                {isHost && (
                  <button
                    type="button"
                    onClick={toggleControlMode}
                    className="w-full py-1.5 px-2 rounded bg-[#313338] hover:bg-[#3F4147] text-[#DBDEE1] flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    {controlMode === "host-only" ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[#F0B232]" />
                        Chỉ Host điều khiển
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-[#23A55A]" />
                        Mọi người điều khiển
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={requestResync}
                  className="w-full py-1.5 px-2 rounded bg-[#5865F2]/20 hover:bg-[#5865F2]/30 text-[#949CF7] flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Đồng bộ lại video
                </button>
              </div>
            </div>
          </div>

          {/* Member List (Grouped Discord Style) */}
          <div className="space-y-3">
            {hosts.length > 0 && (
              <div className="space-y-1">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
                  Chủ phòng — {hosts.length}
                </div>
                {hosts.map((m) => (
                  <div
                    key={m.socketId}
                    className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-[#35373C] transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar name={m.nickname} size="sm" online />
                      <span className="text-sm font-medium text-[#F2F3F5] truncate">
                        {m.nickname}
                        {m.nickname === nickname ? " (Bạn)" : ""}
                      </span>
                    </div>
                    <Crown className="w-3.5 h-3.5 text-[#F0B232] shrink-0" />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
                Thành viên — {guests.length}
              </div>
              {guests.length === 0 ? (
                <p className="px-2 text-xs text-[#6D6F78]">
                  Chưa có khách nào vào
                </p>
              ) : (
                guests.map((m) => (
                  <div
                    key={m.socketId}
                    className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[#35373C] transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar name={m.nickname} size="sm" online />
                      <span className="text-sm text-[#B5BAC1] truncate">
                        {m.nickname}
                        {m.nickname === nickname ? " (Bạn)" : ""}
                      </span>
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => transferHost(m.socketId)}
                        className="opacity-80 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-[#F0B232]/15 hover:bg-[#F0B232]/30 text-[#F0B232] text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer shrink-0"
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

        {/* Voice Controls Strip (Positioned above User Profile Bar so name is never truncated) */}
        <div className="bg-[#232428] border-t border-b border-[#1E1F22] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-[#949BA4]">
            {inVoice ? (
              <span className="text-[#23A55A]">Voice đã kết nối</span>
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
        <div className="h-[54px] bg-[#232428] px-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar name={nickname} size="sm" online />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F2F3F5] truncate">
                {nickname}
              </div>
              <div className="text-[10px] text-[#949BA4] truncate">
                {isHost ? "Chủ phòng (Host)" : "Thành viên"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="p-1.5 rounded hover:bg-[#DA373C]/20 text-[#B5BAC1] hover:text-[#FA777C] transition cursor-pointer shrink-0"
            title="Rời phòng"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* 3. Main Stage + Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#313338]">
        {/* Top Channel Header */}
        <header className="h-12 px-3 sm:px-4 border-b border-[#1F2023] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowSidebar(true)}
              className="lg:hidden p-1.5 rounded hover:bg-[#3F4147] text-[#B5BAC1] cursor-pointer"
              title="Mở menu phòng"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <Tv className="w-4 h-4 text-[#80848E] shrink-0" />
            <span className="font-semibold text-sm text-[#F2F3F5] truncate">
              {roomTitle}
            </span>
            <span className="hidden sm:inline text-xs font-mono px-1.5 py-0.5 rounded bg-[#1E1F22] text-[#949BA4]">
              #{roomId}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isHost ? (
              <button
                type="button"
                onClick={toggleControlMode}
                className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                  controlMode === "host-only"
                    ? "bg-[#F0B232]/15 text-[#F0B232] hover:bg-[#F0B232]/25 border border-[#F0B232]/30"
                    : "bg-[#23A55A]/15 text-[#23A55A] hover:bg-[#23A55A]/25 border border-[#23A55A]/30"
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
                <span className="hidden md:inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-[#1E1F22] text-[#F0B232]">
                  <Lock className="w-3 h-3" />
                  Host đang khóa tua
                </span>
              )
            )}

            <span className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded bg-[#1E1F22] text-[#B5BAC1]">
              <Activity className="w-3.5 h-3.5 text-[#23A55A]" />
              Drift {metrics.lastDriftMs}ms
            </span>

            <span className="hidden sm:inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-[#1E1F22] text-[#B5BAC1]">
              <Users className="w-3.5 h-3.5 text-[#949BA4]" />
              {members.length}
            </span>

            <button
              type="button"
              onClick={inVoice ? toggleMute : joinVoice}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                inVoice
                  ? isMuted
                    ? "bg-[#DA373C]/20 text-[#FA777C] border border-[#DA373C]/30"
                    : "bg-[#23A55A]/20 text-[#6CE09A] border border-[#23A55A]/30"
                  : "bg-[#2B2D31] hover:bg-[#383A40] text-[#DBDEE1]"
              }`}
              title={
                inVoice
                  ? isMuted
                    ? "Nhấn để bật Mic"
                    : "Đang bật Mic (Nhấn để tắt)"
                  : "Tham gia nói chuyện trong phòng"
              }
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
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                rightPanel === "ai"
                  ? "bg-[#5865F2] text-white"
                  : "bg-[#2B2D31] hover:bg-[#383A40] text-[#DBDEE1]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Tóm tắt</span>
            </button>

            <button
              onClick={handleCopyInvite}
              className="px-3 py-1.5 rounded bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Đã chép link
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
              voiceError ? "bg-[#DA373C]" : "bg-[#5865F2]"
            } text-white text-xs text-center py-1.5 px-4 font-medium shrink-0`}
          >
            {voiceError || notice}
          </div>
        )}

        {/* Room Password Prompt */}
        {passwordRequired && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (roomPasswordInput.trim()) {
                  submitRoomPassword(roomPasswordInput.trim());
                }
              }}
              className="w-full max-w-sm bg-[#313338] rounded-lg p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-2 text-[#F2F3F5] font-bold">
                <Lock className="w-5 h-5 text-[#F0B232]" />
                Phòng yêu cầu mật khẩu
              </div>
              <p className="text-xs text-[#B5BAC1]">
                Nhập mật khẩu để vào phòng{" "}
                <span className="text-[#949CF7] font-mono">#{roomId}</span>.
              </p>
              {passwordError && (
                <div className="p-2 rounded bg-[#DA373C]/15 border border-[#DA373C]/40 text-xs text-[#FA777C]">
                  {passwordError}
                </div>
              )}
              <input
                type="password"
                autoFocus
                value={roomPasswordInput}
                onChange={(e) => setRoomPasswordInput(e.target.value)}
                placeholder="Nhập mật khẩu phòng..."
                className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className="flex-1 py-2 rounded bg-[#4E5058] hover:bg-[#6D6F78] text-xs font-medium text-white cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded bg-[#5865F2] hover:bg-[#4752C4] text-xs font-semibold text-white cursor-pointer"
                >
                  Vào phòng
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Workspace Split: Video Stage + Discord Chat */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Video Stage */}
          <section className="flex-1 flex flex-col bg-[#111214] p-3 sm:p-4 gap-3 overflow-y-auto">
            {/* Video URL Bar */}
            <form onSubmit={handleLoadVideo} className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-[#80848E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={videoInput}
                  onChange={(e) => setVideoInput(e.target.value)}
                  disabled={!canControl}
                  placeholder={
                    canControl
                      ? "Dán link YouTube, Bilibili hoặc .mp4 để phát cho cả phòng..."
                      : "Host đã khóa quyền đổi video & tua..."
                  }
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#1E1F22] border border-[#2B2D31] text-xs sm:text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:border-[#5865F2] disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                disabled={!canControl}
                className="px-4 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-xs sm:text-sm font-medium text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Video className="w-4 h-4" />
                Phát
              </button>
            </form>

            {/* Synced Player + Floating Reactions */}
            <div className="relative">
              <VideoPlayer
                ref={playerRef}
                videoState={videoState}
                canControl={canControl}
                onLocalAction={sendSyncAction}
              />
              <FloatingReactions reactions={floatingReactions} />
            </div>

            {/* Bottom Reaction Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#1E1F22] border border-[#2B2D31]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#949BA4] mr-1">Cảm xúc:</span>
                {["🔥", "😂", "❤️", "👏", "😮", "🎉"].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => sendReaction(emoji)}
                    className="w-8 h-8 rounded-md bg-[#2B2D31] hover:bg-[#383A40] flex items-center justify-center text-base transition cursor-pointer active:scale-90"
                    title={`Thả ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="text-xs text-[#949BA4] flex items-center gap-2">
                <span>
                  Độ lệch TB:{" "}
                  <strong className="text-[#23A55A]">
                    {metrics.avgDriftMs}ms
                  </strong>
                </span>
              </div>
            </div>
          </section>

          {/* Right Panel: Authentic Discord Chat or AI Assistant */}
          <aside className="w-full lg:w-[380px] border-t lg:border-t-0 lg:border-l border-[#1F2023] bg-[#313338] flex flex-col h-[46vh] lg:h-auto shrink-0">
            {rightPanel === "chat" ? (
              <>
                {/* Message Feed */}
                <div className="flex-1 overflow-y-auto py-3 space-y-0.5">
                  {messages.length === 0 && (
                    <div className="px-4 py-8 text-center space-y-1">
                      <div className="w-12 h-12 rounded-full bg-[#404249] flex items-center justify-center mx-auto mb-2">
                        <Hash className="w-6 h-6 text-[#F2F3F5]" />
                      </div>
                      <div className="text-base font-bold text-[#F2F3F5]">
                        Chào mừng đến với #{roomTitle}!
                      </div>
                      <p className="text-xs text-[#949BA4]">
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
                          className="px-4 py-1 text-xs text-[#949BA4] flex items-center gap-2"
                        >
                          <span className="text-[#23A55A]">→</span>
                          <span>{msg.text}</span>
                          <span className="text-[10px] text-[#6D6F78]">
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
                        className={`group relative px-4 hover:bg-[#2E3035] transition ${
                          isGrouped ? "py-0.5" : "pt-2.5 pb-0.5 mt-1"
                        }`}
                      >
                        {/* Floating Hover Action */}
                        <button
                          type="button"
                          onClick={() => setReplyTo(msg)}
                          className="opacity-0 group-hover:opacity-100 absolute right-3 -top-2.5 px-2 py-1 rounded bg-[#2B2D31] border border-[#1F2023] shadow text-[11px] text-[#B5BAC1] hover:text-white flex items-center gap-1 transition cursor-pointer z-10"
                          title="Trả lời tin nhắn"
                        >
                          <Reply className="w-3 h-3" />
                          Trả lời
                        </button>

                        {/* Reply Spine */}
                        {msg.replyTo && (
                          <div className="flex items-center gap-1.5 ml-4 mb-1 text-xs text-[#949BA4]">
                            <div className="w-5 h-2.5 border-l-2 border-t-2 border-[#4E5058] rounded-tl-md shrink-0 mt-1" />
                            <span className="font-semibold text-[#DBDEE1] shrink-0">
                              @{msg.replyTo.sender}
                            </span>
                            <span className="truncate opacity-80">
                              {msg.replyTo.text}
                            </span>
                          </div>
                        )}

                        {isGrouped ? (
                          <div className="flex items-baseline gap-3">
                            <span className="w-9 text-[10px] text-[#6D6F78] opacity-0 group-hover:opacity-100 text-right shrink-0 select-none">
                              {formatClockTime(msg.createdAt)}
                            </span>
                            <p className="text-sm text-[#DBDEE1] break-words leading-[1.375rem] flex-1">
                              {msg.text}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-start gap-3">
                            <UserAvatar name={msg.sender} size="md" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-sm text-[#F2F3F5]">
                                  {msg.sender}
                                </span>
                                {msg.isHost && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#5865F2] text-white">
                                    HOST
                                  </span>
                                )}
                                {typeof msg.videoTime === "number" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleJumpToTimestamp(msg.videoTime!)
                                    }
                                    className="inline-flex items-center gap-0.5 text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#2B2D31] text-[#949CF7] hover:bg-[#5865F2]/25 transition cursor-pointer"
                                    title={
                                      canControl
                                        ? "Nhấn để tua tới thời điểm này"
                                        : "Mốc thời gian video"
                                    }
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    {formatVideoTime(msg.videoTime)}
                                  </button>
                                )}
                                <span className="text-[11px] text-[#949BA4]">
                                  {formatClockTime(msg.createdAt)}
                                </span>
                              </div>
                              <p className="text-sm text-[#DBDEE1] break-words leading-[1.375rem] mt-0.5">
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

                {/* Typing Indicator */}
                {typingNicknames.length > 0 && (
                  <div className="px-4 py-1 text-[11px] text-[#DBDEE1] font-medium flex items-center gap-1.5">
                    <span className="inline-flex gap-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#DBDEE1] animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#DBDEE1] animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#DBDEE1] animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span>
                      <strong>{typingNicknames.join(", ")}</strong> đang nhập...
                    </span>
                  </div>
                )}

                {/* Reply Preview */}
                {replyTo && (
                  <div className="mx-3 mt-1 px-3 py-1.5 rounded-t-lg bg-[#2B2D31] border-b border-[#1F2023] flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[#B5BAC1]">
                      Đang trả lời{" "}
                      <strong className="text-[#F2F3F5]">
                        @{replyTo.sender}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="p-0.5 text-[#949BA4] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Discord Chat Input Pill */}
                <form
                  onSubmit={handleSendMessage}
                  className={`px-3 pb-3 ${replyTo ? "" : "pt-2"}`}
                >
                  <div
                    className={`flex items-center gap-2 bg-[#383A40] px-3 py-2 ${
                      replyTo ? "rounded-b-lg" : "rounded-lg"
                    }`}
                  >
                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => handleInputChange(e.target.value)}
                      placeholder={`Nhắn tin tới #${roomTitle}`}
                      className="flex-1 bg-transparent text-sm text-[#DBDEE1] placeholder:text-[#80848E] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="p-1.5 rounded bg-[#5865F2] hover:bg-[#4752C4] text-white transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              /* AI Assistant Panel */
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="p-4 rounded-xl bg-[#2B2D31] border border-[#1F2023] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-[#F2F3F5] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#949CF7]" />
                      AI Tóm tắt thảo luận
                    </div>
                    {summaryProvider && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#5865F2]/20 text-[#949CF7]">
                        {summaryProvider}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#B5BAC1] leading-relaxed">
                    Tổng hợp nhanh những ý chính mọi người vừa thảo luận bằng
                    Gemini LLM.
                  </p>
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={summarizing}
                    className="w-full py-2 rounded bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    {summarizing ? "Đang tóm tắt..." : "Tóm tắt cuộc trò chuyện"}
                  </button>
                  {summaryText && (
                    <div className="p-3 rounded-lg bg-[#1E1F22] text-xs text-[#DBDEE1] whitespace-pre-line leading-relaxed">
                      {summaryText}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#2B2D31] border border-[#1F2023] space-y-3">
                  <div className="text-sm font-bold text-[#F2F3F5] flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-[#23A55A]" />
                    Minh chứng đồng bộ thời gian thực
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#1E1F22]">
                      <div className="text-[#949BA4] text-[11px]">
                        Sync Drift TB
                      </div>
                      <div className="font-bold text-[#23A55A] text-sm mt-0.5">
                        {metrics.avgDriftMs} ms
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#1E1F22]">
                      <div className="text-[#949BA4] text-[11px]">
                        Số lần đồng bộ
                      </div>
                      <div className="font-bold text-[#949CF7] text-sm mt-0.5">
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
