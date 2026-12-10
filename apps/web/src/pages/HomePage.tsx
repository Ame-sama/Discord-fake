import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  ArrowRight,
  RefreshCw,
  LogIn,
  LogOut,
  Lock,
  Tv,
  Users,
  Sparkles,
  Play,
  Radio,
  Film,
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

const POSTER_GRADIENTS = [
  "from-rose-600/90 via-rose-500/80 to-amber-500/80",
  "from-amber-600/90 via-orange-500/80 to-rose-500/80",
  "from-emerald-600/90 via-teal-500/80 to-cyan-500/80",
  "from-violet-600/90 via-fuchsia-500/80 to-rose-500/80",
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
    const title = roomName.trim() || "Phòng chiếu chung mới";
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
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Top Glass Navbar */}
      <header className="sticky top-0 z-30 h-16 bg-[#09090B]/80 backdrop-blur-xl border-b border-white/[0.07]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center text-white shadow-lg shadow-rose-500/20">
              <Tv className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-[#FAFAFA]">
                Tubgether
              </span>
              <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.06] text-[#A1A1AA] border border-white/[0.08]">
                Watch Party
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              <Radio className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
              Đồng bộ &lt; 100ms
            </span>

            {authUser ? (
              <div className="flex items-center gap-2.5 pl-2 pr-1.5 py-1 rounded-full bg-[#18181B] border border-white/[0.08]">
                <UserAvatar name={displayUser} size="sm" online />
                <span className="text-xs font-semibold text-[#FAFAFA] hidden sm:inline max-w-[120px] truncate">
                  {displayUser}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Đăng xuất"
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10 text-[#A1A1AA] hover:text-white transition cursor-pointer"
                  title="Đăng xuất"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-lg shadow-rose-500/20"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                Đăng nhập
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero Section */}
        <section className="relative rounded-3xl bg-[#111114] border border-white/[0.08] p-6 sm:p-10 overflow-hidden shadow-2xl">
          <div className="absolute -top-28 -right-28 w-80 h-80 rounded-full bg-rose-500/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-28 -left-28 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

          <div className="relative grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/25">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Rạp chiếu chung • Voice Lounge • Gemini AI
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.15] text-[#FAFAFA]">
                Xem video cùng bạn bè,{" "}
                <span className="bg-gradient-to-r from-rose-400 via-pink-400 to-amber-300 bg-clip-text text-transparent">
                  đồng bộ từng khoảnh khắc.
                </span>
              </h1>

              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-xl">
                Hỗ trợ YouTube, Bilibili và link MP4. Mọi thao tác phát, tạm
                dừng, tua video đều đồng bộ tức thì kèm nói chuyện Voice và trợ
                lý AI tóm tắt hội thoại.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[240px] max-w-sm">
                  <label
                    htmlFor="home-nickname"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                  >
                    Tên hiển thị của bạn
                  </label>
                  <input
                    id="home-nickname"
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="VD: Minh Quân (để trống = ngẫu nhiên)"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#18181B] border border-white/[0.1] text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500 transition"
                  />
                </div>
              </div>
            </div>

            {/* Bento Action Cards */}
            <div className="lg:col-span-5 space-y-4">
              {/* Create Room Card */}
              <form
                onSubmit={handleCreateRoom}
                className="bg-[#18181B] border border-white/[0.08] rounded-2xl p-5 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#FAFAFA]">
                    Tạo phòng chiếu mới
                  </h2>
                  <span className="text-[11px] text-[#A1A1AA]">
                    Tùy chọn mật khẩu
                  </span>
                </div>
                <input
                  id="create-room-input"
                  type="text"
                  aria-label="Tên phòng mới"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Tên phòng (VD: Đêm phim cuối tuần)"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500 transition"
                />
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Lock
                      className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="password"
                      aria-label="Mật khẩu phòng (tùy chọn)"
                      value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)}
                      placeholder="Mật khẩu"
                      className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500 transition"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 shadow-md shadow-rose-500/20"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Tạo phòng
                  </button>
                </div>
              </form>

              {/* Join Room Card */}
              <form
                onSubmit={handleJoinRoom}
                className="bg-[#18181B] border border-white/[0.08] rounded-2xl p-5 space-y-3 shadow-lg"
              >
                <h2 className="text-sm font-bold text-[#FAFAFA]">
                  Tham gia bằng mã phòng
                </h2>
                <div className="flex gap-2">
                  <input
                    id="join-code-input"
                    type="text"
                    aria-label="Mã phòng"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="Nhập mã phòng (VD: abc123)"
                    className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-emerald-500 transition"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    Vào ngay
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        {/* Live Screening Rooms */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Film className="w-5 h-5 text-rose-400" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#FAFAFA]">
                Phòng đang công chiếu ({rooms.length})
              </h2>
            </div>

            <button
              type="button"
              onClick={fetchRooms}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-white/[0.08] text-xs font-medium text-[#D4D4D8] flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingRooms ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Làm mới
            </button>
          </div>

          {rooms.length === 0 ? (
            <div className="p-12 rounded-2xl bg-[#111114] border border-dashed border-white/[0.1] text-center space-y-2">
              <Users
                className="w-8 h-8 text-[#71717A] mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-[#FAFAFA]">
                Chưa có phòng chiếu nào đang hoạt động
              </p>
              <p className="text-xs text-[#A1A1AA]">
                Hãy tạo một phòng chiếu ở phía trên và gửi link mời bạn bè vào
                xem chung!
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {rooms.map((room, idx) => (
                <div
                  key={room.roomId}
                  onClick={() => handleQuickJoin(room.roomId, room.roomName)}
                  className="group rounded-2xl bg-[#111114] hover:bg-[#18181B] border border-white/[0.08] hover:border-rose-500/40 overflow-hidden transition-all duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between shadow-lg"
                >
                  <div
                    className={`h-24 bg-gradient-to-br ${
                      POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length]
                    } p-4 flex items-start justify-between relative`}
                  >
                    <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-black/50 text-white backdrop-blur-sm inline-flex items-center gap-1">
                      #{room.roomId}
                      {room.hasPassword && (
                        <Lock className="w-3 h-3 text-amber-300" />
                      )}
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/55 text-white flex items-center gap-1.5 backdrop-blur-sm font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      {room.memberCount} đang xem
                    </span>
                  </div>

                  <div className="p-4 space-y-3.5">
                    <div>
                      <h3 className="font-bold text-[#FAFAFA] group-hover:text-rose-300 transition truncate">
                        {room.roomName}
                      </h3>
                      <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
                        {room.videoUrl}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.07] text-xs">
                      <span className="flex items-center gap-2 text-[#D4D4D8]">
                        <UserAvatar name={room.hostName} size="sm" />
                        <span className="truncate max-w-[120px] font-medium">
                          {room.hostName}
                        </span>
                      </span>
                      <span className="text-rose-400 font-semibold inline-flex items-center gap-1">
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Vào phòng
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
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
