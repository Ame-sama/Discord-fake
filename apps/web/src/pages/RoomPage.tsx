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
} from "lucide-react";
import {
  VideoPlayer,
  type VideoPlayerHandle,
} from "../components/VideoPlayer";
import { FloatingReactions } from "../components/FloatingReactions";
import { useWatchParty } from "../hooks/useWatchParty";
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
  } = useWatchParty({
    roomId,
    roomName: state.roomName,
    nickname,
    initialPassword: state.password,
    playerRef,
  });

  const [copied, setCopied] = useState(false);
  const [videoInput, setVideoInput] = useState("");
  const [activeTab, setActiveTab] = useState<"chat" | "members" | "ai">("chat");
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
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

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

  return (
    <div className="h-screen bg-[#0b0d14] text-slate-100 flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 border-b border-white/10 bg-[#0f121d] px-4 flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate("/")}
            className="p-2 rounded-lg hover:bg-white/10 text-slate-300 transition cursor-pointer"
            title="Rời phòng"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-semibold text-sm sm:text-base text-white truncate">
                {roomTitle}
              </h1>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 shrink-0">
                #{roomId}
              </span>
              {isHost && (
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                  <Crown className="w-3 h-3" />
                  Host
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
              connected
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                : "bg-rose-500/10 text-rose-400 border-rose-500/20"
            }`}
            title={`Độ lệch đồng bộ gần nhất: ${metrics.lastDriftMs}ms | Trung bình: ${metrics.avgDriftMs}ms (${metrics.syncCount} lần)`}
          >
            <Activity className="w-3.5 h-3.5" />
            {connected
              ? `Live • Drift ${metrics.lastDriftMs}ms`
              : "Đang kết nối..."}
          </span>

          {isHost && (
            <button
              onClick={toggleControlMode}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition cursor-pointer"
              title="Chuyển quyền điều khiển video"
            >
              {controlMode === "host-only" ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Chỉ Host
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                  Mọi người
                </>
              )}
            </button>
          )}

          <button
            onClick={requestResync}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
            title="Đồng bộ lại thời gian video với phòng"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Đồng bộ</span>
          </button>

          <button
            onClick={handleCopyInvite}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Đã sao chép
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Mời bạn bè
              </>
            )}
          </button>
        </div>
      </header>

      {/* Toast Notice */}
      {notice && (
        <div className="bg-indigo-600/90 text-white text-xs text-center py-1.5 px-4 font-medium shrink-0">
          {notice}
        </div>
      )}

      {/* Room Password Prompt */}
      {passwordRequired && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (roomPasswordInput.trim()) {
                submitRoomPassword(roomPasswordInput.trim());
              }
            }}
            className="w-full max-w-sm bg-[#131726] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-2 text-white font-bold">
              <Lock className="w-5 h-5 text-amber-400" />
              Phòng yêu cầu mật khẩu
            </div>
            <p className="text-xs text-slate-400">
              Vui lòng nhập mật khẩu để tham gia phòng{" "}
              <span className="text-indigo-300 font-mono">#{roomId}</span>.
            </p>
            {passwordError && (
              <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
                {passwordError}
              </div>
            )}
            <input
              type="password"
              autoFocus
              value={roomPasswordInput}
              onChange={(e) => setRoomPasswordInput(e.target.value)}
              placeholder="Nhập mật khẩu phòng..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate("/")}
                className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
              >
                Vào phòng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Video Area */}
        <section className="flex-1 flex flex-col bg-[#080a10] p-3 sm:p-4 gap-3 overflow-y-auto">
          <form onSubmit={handleLoadVideo} className="flex gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={videoInput}
                onChange={(e) => setVideoInput(e.target.value)}
                disabled={!canControl}
                placeholder={
                  canControl
                    ? "Dán link YouTube hoặc link .mp4 để đổi video cho cả phòng..."
                    : "Chỉ Host mới có quyền đổi video..."
                }
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#131726] border border-white/10 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={!canControl}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs sm:text-sm font-medium text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <Video className="w-4 h-4 text-indigo-400" />
              Phát video
            </button>
          </form>

          {/* Synced Player + Floating Emoji Reactions */}
          <div className="relative">
            <VideoPlayer
              ref={playerRef}
              videoState={videoState}
              canControl={canControl}
              onLocalAction={sendSyncAction}
            />
            <FloatingReactions reactions={floatingReactions} />
          </div>

          {/* Emoji Reactions & Sync Metrics */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#131726] border border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 mr-1">Cảm xúc:</span>
              {["🔥", "😂", "❤️", "👏", "😮", "🎉"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => sendReaction(emoji)}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-base transition cursor-pointer active:scale-90"
                  title={`Thả ${emoji} cho cả phòng`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span>
                Độ lệch TB:{" "}
                <strong className="text-emerald-400">
                  {metrics.avgDriftMs}ms
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Right Sidebar */}
        <aside className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0f121d] flex flex-col h-[45vh] lg:h-auto shrink-0">
          <div className="grid grid-cols-3 border-b border-white/10 p-1.5 gap-1 bg-[#0b0d14]/50">
            <button
              onClick={() => setActiveTab("chat")}
              className={`py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === "chat"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Thảo luận
            </button>
            <button
              onClick={() => setActiveTab("members")}
              className={`py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === "members"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Thành viên ({members.length})
            </button>
            <button
              onClick={() => setActiveTab("ai")}
              className={`py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === "ai"
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Trợ lý
            </button>
          </div>

          {activeTab === "chat" && (
            <>
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {messages.length === 0 && (
                  <div className="text-center text-xs text-slate-500 py-8">
                    Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện!
                  </div>
                )}

                {messages.map((msg) =>
                  msg.type === "system" ? (
                    <div
                      key={msg.id}
                      className="text-center text-[11px] text-slate-400 py-1"
                    >
                      <span className="px-2.5 py-0.5 rounded-full bg-white/5">
                        {msg.text}
                      </span>
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className="group p-2.5 rounded-xl bg-white/[0.03] border border-white/5 hover:border-white/10 space-y-1 transition"
                    >
                      {msg.replyTo && (
                        <div className="text-[11px] text-slate-400 border-l-2 border-indigo-500/60 pl-2 py-0.5 bg-white/[0.02] rounded-r truncate">
                          <span className="font-medium text-indigo-300">
                            {msg.replyTo.sender}:{" "}
                          </span>
                          {msg.replyTo.text}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-indigo-300 truncate">
                            {msg.sender}
                          </span>
                          {msg.isHost && (
                            <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          {typeof msg.videoTime === "number" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleJumpToTimestamp(msg.videoTime!)
                              }
                              className="inline-flex items-center gap-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 transition cursor-pointer"
                              title={
                                canControl
                                  ? "Nhấn để tua tới thời điểm này"
                                  : "Thời điểm video khi gửi"
                              }
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {formatVideoTime(msg.videoTime)}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setReplyTo(msg)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                            title="Trả lời"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                          <span className="text-slate-500 text-[11px]">
                            {formatClockTime(msg.createdAt)}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-slate-200 break-words leading-snug">
                        {msg.text}
                      </p>
                    </div>
                  )
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Typing Indicator */}
              {typingNicknames.length > 0 && (
                <div className="px-3 py-1 text-[11px] text-indigo-300 italic bg-[#0b0d14]/40">
                  {typingNicknames.join(", ")} đang nhập...
                </div>
              )}

              {/* Reply Preview */}
              {replyTo && (
                <div className="px-3 py-1.5 bg-indigo-500/10 border-t border-indigo-500/20 flex items-center justify-between gap-2 text-xs">
                  <div className="truncate text-slate-300">
                    Đang trả lời{" "}
                    <span className="font-semibold text-indigo-300">
                      {replyTo.sender}
                    </span>
                    : {replyTo.text}
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-white/10 flex gap-2 bg-[#0b0d14]/40"
              >
                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder="Nhập tin nhắn thảo luận..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[#131726] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}

          {activeTab === "members" && (
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {members.map((m) => (
                <div
                  key={m.socketId}
                  className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-xs font-bold">
                      {m.nickname.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-white">
                        {m.nickname}
                        {m.nickname === nickname ? " (Bạn)" : ""}
                      </div>
                      <div className="text-[11px] text-emerald-400">
                        Đang online
                      </div>
                    </div>
                  </div>
                  {m.isHost && (
                    <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                      <Crown className="w-3 h-3" />
                      Host
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === "ai" && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
              {/* Chat Summarizer */}
              <div className="p-3.5 rounded-xl bg-violet-500/10 border border-violet-500/25 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-violet-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    Tóm tắt thảo luận
                  </div>
                  {summaryProvider && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-200">
                      {summaryProvider}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tổng hợp nhanh nội dung nhóm đã bàn luận khi bạn mới vào phòng.
                </p>
                <button
                  type="button"
                  onClick={handleSummarize}
                  disabled={summarizing}
                  className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                >
                  {summarizing ? "Đang tóm tắt..." : "Tóm tắt cuộc trò chuyện"}
                </button>
                {summaryText && (
                  <div className="p-2.5 rounded-lg bg-[#0b0d14]/80 border border-white/10 text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                    {summaryText}
                  </div>
                )}
              </div>

              {/* Sync Benchmark Metrics */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  Minh chứng đồng bộ thời gian thực
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-[#0b0d14] border border-white/5">
                    <div className="text-slate-400 text-[11px]">Sync Drift TB</div>
                    <div className="font-bold text-emerald-400 mt-0.5">
                      {metrics.avgDriftMs} ms
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#0b0d14] border border-white/5">
                    <div className="text-slate-400 text-[11px]">Số lần đồng bộ</div>
                    <div className="font-bold text-indigo-400 mt-0.5">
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
  );
}
