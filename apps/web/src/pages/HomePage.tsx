import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Compass,
  Plus,
  ArrowRight,
  RefreshCw,
  LogIn,
  LogOut,
  Lock,
  Tv,
  Users,
  Sparkles,
  Hash,
  Play,
  Radio,
} from "lucide-react";
import { AuthModal, type AuthUser } from "../components/AuthModal";
import { UserAvatar } from "../components/UserAvatar";
import { apiUrl } from "../lib/api";

interface PublicRoom {
  roomId: string;
  roomName: string;
  memberCount: number;
  hostName: string;
  videoUrl: string;
  isPlaying: boolean;
  hasPassword?: boolean;
}

const BANNER_GRADIENTS = [
  "from-[#5865F2] via-[#6366F1] to-[#8B5CF6]",
  "from-[#059669] via-[#10B981] to-[#0EA5E9]",
  "from-[#D97706] via-[#F59E0B] to-[#EF4444]",
  "from-[#4F46E5] via-[#3B82F6] to-[#06B6D4]",
];

function generateRoomId() {
  return Math.random().toString(36).substring(2, 8);
}

export default function HomePage() {
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(
    () => localStorage.getItem("wp_nickname") || ""
  );
  const [roomName, setRoomName] = useState("");
  const [roomPassword, setRoomPassword] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem("wp_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const fetchRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch(apiUrl("/api/rooms"));
      if (res.ok) {
        const data = await res.json();
        setRooms(data.rooms || []);
      }
    } catch {
      // Ignore network errors while server wakes up
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    fetchRooms();
    const timer = window.setInterval(fetchRooms, 8000);
    return () => window.clearInterval(timer);
  }, []);

  const saveNickname = (name: string) => {
    const finalName =
      name.trim() || `Guest_${Math.floor(100 + Math.random() * 900)}`;
    localStorage.setItem("wp_nickname", finalName);
    return finalName;
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    saveNickname(nickname);
    const id = generateRoomId();
    const title = roomName.trim() || "Phòng xem chung mới";
    navigate(`/room/${id}`, {
      state: {
        roomName: title,
        isHost: true,
        password: roomPassword.trim() || undefined,
      },
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    saveNickname(nickname);
    navigate(`/room/${joinCode.trim()}`);
  };

  const handleQuickJoin = (roomId: string, name: string) => {
    saveNickname(nickname);
    navigate(`/room/${roomId}`, { state: { roomName: name, isHost: false } });
  };

  const handleLogout = () => {
    localStorage.removeItem("wp_token");
    localStorage.removeItem("wp_user");
    setAuthUser(null);
  };

  const displayUser = authUser?.displayName || nickname.trim() || "Khách (Guest)";

  return (
    <div className="h-screen bg-[#22242A] text-[#F3F4F6] flex overflow-hidden">
      {/* 1. Server Rail (Void Layer #121316) */}
      <nav
        aria-label="Thanh điều hướng nhanh"
        className="w-[72px] bg-[#121316] border-r border-white/[0.06] flex flex-col items-center py-3.5 gap-2.5 shrink-0 overflow-y-auto"
      >
        <div className="relative flex items-center justify-center w-full">
          <span className="absolute left-0 w-1 h-9 bg-[#F3F4F6] rounded-r-full" />
          <button
            type="button"
            aria-label="Trang chủ CineSync"
            className="w-12 h-12 rounded-2xl bg-[#5865F2] text-white flex items-center justify-center shadow-lg shadow-[#5865F2]/25 cursor-pointer transition"
          >
            <Tv className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="w-8 h-px bg-white/[0.08] my-1" />

        {rooms.map((room) => (
          <div
            key={room.roomId}
            className="group relative flex items-center justify-center w-full"
          >
            <span className="absolute left-0 w-1 h-0 group-hover:h-5 bg-[#F3F4F6] rounded-r-full transition-all" />
            <button
              type="button"
              aria-label={`Tham gia phòng ${room.roomName}`}
              onClick={() => handleQuickJoin(room.roomId, room.roomName)}
              className="w-12 h-12 rounded-full group-hover:rounded-2xl bg-[#22242A] group-hover:bg-[#5865F2] border border-white/[0.07] text-[#F3F4F6] font-semibold text-xs flex items-center justify-center transition-all cursor-pointer"
              title={`${room.roomName} (${room.memberCount} đang xem)`}
            >
              {room.roomName.slice(0, 2).toUpperCase()}
            </button>
          </div>
        ))}

        <button
          type="button"
          aria-label="Tạo phòng xem mới"
          onClick={() => document.getElementById("create-room-input")?.focus()}
          className="w-12 h-12 rounded-full hover:rounded-2xl bg-[#22242A] hover:bg-[#22C55E] border border-white/[0.07] text-[#22C55E] hover:text-white flex items-center justify-center transition-all cursor-pointer"
          title="Tạo phòng xem mới"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
        </button>
      </nav>

      {/* 2. Left Sidebar (#1B1D21) */}
      <aside className="hidden md:flex w-64 bg-[#1B1D21] border-r border-white/[0.06] flex-col shrink-0">
        <div className="h-14 px-4 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[15px] text-[#F3F4F6]">
              CineSync
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#5865F2]/20 text-[#818CF8] border border-[#5865F2]/30">
              Watch Party
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          <div className="space-y-1">
            <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3]">
              Khám phá
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#2A2D35] text-[#F3F4F6] text-sm font-medium border border-white/[0.06]">
              <Compass className="w-4 h-4 text-[#818CF8]" aria-hidden="true" />
              Phòng công khai
            </div>
            <button
              type="button"
              onClick={() =>
                document.getElementById("create-room-input")?.focus()
              }
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05] text-sm font-medium transition cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tạo phòng xem
            </button>
            <button
              type="button"
              onClick={() => document.getElementById("join-code-input")?.focus()}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05] text-sm font-medium transition cursor-pointer"
            >
              <Hash className="w-4 h-4" aria-hidden="true" />
              Vào bằng mã
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A1A7B3] flex items-center justify-between">
              <span>Đang hoạt động</span>
              <span className="font-mono text-[#F3F4F6]">{rooms.length}</span>
            </div>
            {rooms.length === 0 ? (
              <p className="px-2.5 py-1 text-xs text-[#6B7280]">
                Chưa có phòng nào đang mở
              </p>
            ) : (
              rooms.map((room) => (
                <button
                  key={room.roomId}
                  type="button"
                  onClick={() => handleQuickJoin(room.roomId, room.roomName)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.05] text-xs transition cursor-pointer"
                >
                  <span className="truncate flex items-center gap-2">
                    <Hash className="w-3.5 h-3.5 shrink-0 text-[#6B7280]" />
                    <span className="truncate font-medium">{room.roomName}</span>
                  </span>
                  <span className="text-[11px] font-mono text-[#22C55E] font-semibold shrink-0">
                    {room.memberCount}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* User Bar (#16181C) */}
        <div className="h-[60px] bg-[#16181C] border-t border-white/[0.06] px-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar name={displayUser} size="sm" online />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                {displayUser}
              </div>
              <div className="text-[11px] text-[#A1A7B3] truncate">
                {authUser ? `@${authUser.username}` : "Chế độ khách"}
              </div>
            </div>
          </div>

          {authUser ? (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Đăng xuất"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/[0.08] text-[#A1A7B3] hover:text-[#F3F4F6] transition cursor-pointer"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold transition cursor-pointer shrink-0"
            >
              Đăng nhập
            </button>
          )}
        </div>
      </aside>

      {/* 3. Main Workspace (#22242A) */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#22242A]">
        <header className="h-14 px-4 sm:px-6 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-5 h-5 text-[#818CF8] shrink-0" aria-hidden="true" />
            <h1 className="font-bold text-[15px] text-[#F3F4F6] truncate">
              Phòng xem video & Thảo luận đồng bộ
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[#22C55E]/10 text-[#4ADE80] border border-[#22C55E]/20 font-medium">
              <Radio className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
              Đồng bộ thời gian thực
            </span>

            <div className="md:hidden">
              {authUser ? (
                <button
                  onClick={handleLogout}
                  className="px-3 py-2 rounded-lg bg-[#2A2D35] text-xs text-[#F3F4F6] flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Thoát
                </button>
              ) : (
                <button
                  onClick={() => setAuthOpen(true)}
                  className="px-3 py-2 rounded-lg bg-[#5865F2] text-xs text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Đăng nhập
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-8 max-w-6xl w-full mx-auto">
          {/* Hero Bento Card */}
          <section className="rounded-2xl bg-[#1B1D21] border border-white/[0.07] p-6 sm:p-8 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
            <div className="absolute -right-24 -top-24 w-64 h-64 rounded-full bg-[#5865F2]/15 blur-3xl pointer-events-none" />
            <div className="space-y-2.5 max-w-xl relative">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#5865F2]/15 text-[#818CF8] border border-[#5865F2]/25">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Watch Party + Voice Chat + Gemini AI
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F3F4F6]">
                Xem chung cùng bạn bè không độ trễ
              </h2>
              <p className="text-sm text-[#A1A7B3] leading-relaxed">
                Tạo phòng trong 1 giây, đồng bộ Play/Pause/Tua video dưới 100ms,
                nói chuyện Voice trực tiếp và tóm tắt thảo luận bằng AI.
              </p>
            </div>

            <div className="bg-[#22242A] border border-white/[0.08] rounded-xl p-4 w-full lg:w-72 shrink-0 space-y-2 relative">
              <label
                htmlFor="home-nickname"
                className="block text-xs font-semibold text-[#D1D5DB]"
              >
                Tên hiển thị của bạn
              </label>
              <input
                id="home-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="VD: Minh Quân (trống = ngẫu nhiên)"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
              />
            </div>
          </section>

          {/* Action Cards */}
          <section className="grid md:grid-cols-2 gap-5">
            <form
              onSubmit={handleCreateRoom}
              className="bg-[#2A2D35] rounded-2xl p-6 border border-white/[0.07] space-y-4 shadow-sm"
            >
              <div>
                <h3 className="text-base font-bold text-[#F3F4F6]">
                  Tạo phòng xem mới
                </h3>
                <p className="text-xs text-[#A1A7B3] mt-0.5">
                  Mở phòng riêng hoặc công khai và mời bạn bè qua đường link.
                </p>
              </div>
              <input
                id="create-room-input"
                type="text"
                aria-label="Tên phòng mới"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Tên phòng (VD: Xem phim tối thứ 7)"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
              />
              <div className="flex gap-2.5">
                <div className="relative flex-1">
                  <Lock
                    className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="password"
                    aria-label="Mật khẩu phòng (tùy chọn)"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    placeholder="Mật khẩu (tùy chọn)"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer shrink-0 shadow-lg shadow-[#5865F2]/20"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Tạo phòng
                </button>
              </div>
            </form>

            <form
              onSubmit={handleJoinRoom}
              className="bg-[#2A2D35] rounded-2xl p-6 border border-white/[0.07] flex flex-col justify-between space-y-4 shadow-sm"
            >
              <div>
                <h3 className="text-base font-bold text-[#F3F4F6]">
                  Tham gia bằng mã phòng
                </h3>
                <p className="text-xs text-[#A1A7B3] mt-0.5">
                  Nhập mã phòng bạn bè vừa gửi để vào xem chung ngay lập tức.
                </p>
              </div>
              <div className="flex gap-2.5">
                <input
                  id="join-code-input"
                  type="text"
                  aria-label="Mã phòng"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Nhập mã phòng (VD: abc123)"
                  className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#22C55E] transition"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer shrink-0"
                >
                  Vào ngay
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <p className="text-xs text-[#A1A7B3]">
                Hỗ trợ link YouTube, Bilibili (.com / .tv/vi) và video `.mp4`.
              </p>
            </form>
          </section>

          {/* Active Public Rooms */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#A1A7B3] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#818CF8]" aria-hidden="true" />
                Phòng đang hoạt động ({rooms.length})
              </h3>
              <button
                type="button"
                onClick={fetchRooms}
                className="min-h-[36px] text-xs text-[#D1D5DB] hover:text-white flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2A2D35] hover:bg-[#343842] border border-white/[0.07] transition cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingRooms ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Làm mới
              </button>
            </div>

            {rooms.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#2A2D35]/60 border border-dashed border-white/[0.1] text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#F3F4F6]">
                  Chưa có phòng nào đang mở lúc này
                </p>
                <p className="text-xs text-[#A1A7B3]">
                  Hãy tạo một phòng mới ở phía trên và gửi link cho bạn bè để
                  bắt đầu xem chung!
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {rooms.map((room, idx) => (
                  <div
                    key={room.roomId}
                    onClick={() => handleQuickJoin(room.roomId, room.roomName)}
                    className="group rounded-2xl bg-[#2A2D35] hover:bg-[#30343E] border border-white/[0.07] hover:border-[#5865F2]/50 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between shadow-sm hover:shadow-xl"
                  >
                    <div
                      className={`h-20 bg-gradient-to-r ${
                        BANNER_GRADIENTS[idx % BANNER_GRADIENTS.length]
                      } p-3.5 flex items-start justify-between`}
                    >
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-black/45 text-white backdrop-blur-sm inline-flex items-center gap-1">
                        #{room.roomId}
                        {room.hasPassword && (
                          <Lock className="w-3 h-3 text-[#FCD34D]" />
                        )}
                      </span>
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/50 text-white flex items-center gap-1.5 backdrop-blur-sm font-medium">
                        <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                        {room.memberCount} đang xem
                      </span>
                    </div>

                    <div className="p-4 space-y-3">
                      <div>
                        <h4 className="font-bold text-[#F3F4F6] group-hover:text-white truncate">
                          {room.roomName}
                        </h4>
                        <p className="text-xs text-[#A1A7B3] truncate mt-0.5">
                          {room.videoUrl}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-white/[0.07] text-xs text-[#A1A7B3]">
                        <span className="flex items-center gap-2">
                          <UserAvatar name={room.hostName} size="sm" />
                          <span className="truncate max-w-[110px] font-medium text-[#D1D5DB]">
                            {room.hostName}
                          </span>
                        </span>
                        <span className="text-[#818CF8] font-semibold inline-flex items-center gap-1">
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Tham gia
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(user) => {
          setAuthUser(user);
          setNickname(user.displayName);
        }}
      />
    </div>
  );
}
