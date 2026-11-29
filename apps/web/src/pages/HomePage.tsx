import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Play,
  Users,
  Sparkles,
  Plus,
  ArrowRight,
  Radio,
  Tv,
  RefreshCw,
  LogIn,
  LogOut,
  Lock,
  UserCheck,
} from "lucide-react";
import { AuthModal, type AuthUser } from "../components/AuthModal";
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
      // Ignore network errors when server is starting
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

  const handleLogout = () => {
    localStorage.removeItem("wp_token");
    localStorage.removeItem("wp_user");
    setAuthUser(null);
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

  return (
    <div className="min-h-screen bg-[#0b0d14] text-slate-100 flex flex-col">
      {/* Navbar */}
      <header className="border-b border-white/10 bg-[#0f121d]/80 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Tv className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-white">
                CineSync
              </span>
              <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                Watch Party
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              Realtime Sync Active
            </span>

            {authUser ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                  <UserCheck className="w-3.5 h-3.5" />
                  {authUser.displayName}
                </span>
                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition cursor-pointer"
                  title="Đăng xuất"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Đăng nhập
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero & Action Cards */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Đồng bộ thời gian thực & Tích hợp AI phân tích cảm xúc
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-white">
              Xem video cùng nhau,{" "}
              <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
                thảo luận không độ trễ.
              </span>
            </h1>
            <p className="text-slate-400 text-base sm:text-lg leading-relaxed">
              Tạo phòng xem chung chỉ với một cú nhấp chuột. Mọi thao tác Play,
              Pause, Tua video đều được đồng bộ tức thì kèm chat nhóm, thả cảm
              xúc và trợ lý AI tóm tắt nội dung.
            </p>

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="text-indigo-400 font-semibold text-sm">
                  &lt; 100ms
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Đồng bộ Socket.IO
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="text-violet-400 font-semibold text-sm">
                  AI Tóm tắt
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Tổng hợp thảo luận
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="text-emerald-400 font-semibold text-sm">
                  Guest Mode
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Vào phòng nhanh
                </div>
              </div>
            </div>
          </div>

          {/* Form Card */}
          <div className="lg:col-span-6 bg-[#131726] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-6">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Tên hiển thị của bạn (Nickname)
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="VD: Minh Quân (để trống sẽ tạo tên ngẫu nhiên)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition"
              />
            </div>

            <div className="h-px bg-white/10" />

            {/* Create Room */}
            <form onSubmit={handleCreateRoom} className="space-y-3">
              <label className="block text-sm font-semibold text-white">
                Tạo phòng xem mới
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Đặt tên phòng (VD: Xem phim tối thứ 7)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Tạo phòng
                </button>
              </div>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="Mật khẩu phòng (không bắt buộc — để trống nếu công khai)"
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#0b0d14] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </form>

            {/* Join Room */}
            <form onSubmit={handleJoinRoom} className="space-y-3">
              <label className="block text-sm font-semibold text-white">
                Tham gia bằng mã phòng
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Nhập mã phòng (VD: abc123)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500 transition"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  Vào ngay
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Public Rooms */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-400" />
              Phòng đang hoạt động ({rooms.length})
            </h2>
            <button
              onClick={fetchRooms}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingRooms ? "animate-spin" : ""}`}
              />
              Làm mới
            </button>
          </div>

          {rooms.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#131726]/60 border border-dashed border-white/10 text-center space-y-2">
              <p className="text-sm text-slate-300">
                Hiện chưa có phòng nào đang mở.
              </p>
              <p className="text-xs text-slate-500">
                Hãy tạo một phòng mới ở phía trên, sau đó mở thêm tab trình
                duyệt khác để test đồng bộ thời gian thực!
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <div
                  key={room.roomId}
                  onClick={() => handleQuickJoin(room.roomId, room.roomName)}
                  className="group p-4 rounded-2xl bg-[#131726] border border-white/10 hover:border-indigo-500/50 transition cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/5 text-slate-300 inline-flex items-center gap-1">
                        #{room.roomId}
                        {room.hasPassword && (
                          <Lock className="w-3 h-3 text-amber-400" />
                        )}
                      </span>
                      <span className="text-xs text-emerald-400 flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        {room.memberCount} đang xem
                      </span>
                    </div>
                    <h3 className="font-semibold text-white group-hover:text-indigo-300 transition">
                      {room.roomName}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1">
                      {room.videoUrl}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-white/5 text-xs text-slate-400">
                    <span>Host: {room.hostName}</span>
                    <span className="text-indigo-400 font-medium inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Tham gia
                    </span>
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
