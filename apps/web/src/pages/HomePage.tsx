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
  "from-[#5865F2] to-[#EB459E]",
  "from-[#23A55A] to-[#00A8FC]",
  "from-[#F0B232] to-[#ED4245]",
  "from-[#5865F2] to-[#00A8FC]",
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
    <div className="h-screen bg-[#313338] text-[#DBDEE1] flex overflow-hidden">
      {/* 1. Discord Server Rail (Far Left) */}
      <nav className="w-[72px] bg-[#1E1F22] flex flex-col items-center py-3 gap-2 shrink-0 overflow-y-auto">
        {/* Home Button (Active) */}
        <div className="relative flex items-center justify-center w-full">
          <span className="absolute left-0 w-1 h-10 bg-white rounded-r-full" />
          <button
            type="button"
            className="w-12 h-12 rounded-[16px] bg-[#5865F2] text-white flex items-center justify-center shadow-md cursor-pointer transition-all"
            title="Trang chủ CineSync"
          >
            <Tv className="w-6 h-6" />
          </button>
        </div>

        <div className="w-8 h-[2px] bg-[#35363C] rounded-full my-1" />

        {/* Active Room Icons */}
        {rooms.map((room) => (
          <div
            key={room.roomId}
            className="group relative flex items-center justify-center w-full"
          >
            <span className="absolute left-0 w-1 h-0 group-hover:h-5 bg-white rounded-r-full transition-all" />
            <button
              type="button"
              onClick={() => handleQuickJoin(room.roomId, room.roomName)}
              className="w-12 h-12 rounded-full group-hover:rounded-[16px] bg-[#313338] group-hover:bg-[#5865F2] text-[#DBDEE1] group-hover:text-white font-semibold text-sm flex items-center justify-center transition-all cursor-pointer"
              title={`${room.roomName} (${room.memberCount} đang xem)`}
            >
              {room.roomName.slice(0, 2).toUpperCase()}
            </button>
          </div>
        ))}

        {/* Quick Create Room Icon */}
        <button
          type="button"
          onClick={() => {
            document.getElementById("create-room-input")?.focus();
          }}
          className="w-12 h-12 rounded-full hover:rounded-[16px] bg-[#313338] hover:bg-[#23A55A] text-[#23A55A] hover:text-white flex items-center justify-center transition-all cursor-pointer"
          title="Tạo phòng xem mới"
        >
          <Plus className="w-6 h-6" />
        </button>
      </nav>

      {/* 2. Discord Left Sidebar (Navigation + User Profile Bar) */}
      <aside className="hidden md:flex w-60 bg-[#2B2D31] flex-col shrink-0">
        {/* Top Brand Header */}
        <div className="h-12 px-4 border-b border-[#1F2023] flex items-center justify-between shadow-sm shrink-0">
          <span className="font-bold text-[15px] text-[#F2F3F5] truncate">
            CineSync Party
          </span>
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#5865F2]/20 text-[#949CF7]">
            LIVE
          </span>
        </div>

        {/* Sidebar Links */}
        <div className="flex-1 overflow-y-auto p-2 space-y-4">
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
              Khám phá
            </div>
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded bg-[#404249] text-[#F2F3F5] text-sm font-medium">
              <Compass className="w-4 h-4 text-[#F2F3F5]" />
              Phòng công khai
            </div>
            <button
              type="button"
              onClick={() => document.getElementById("create-room-input")?.focus()}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C] text-sm font-medium transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo phòng xem
            </button>
            <button
              type="button"
              onClick={() => document.getElementById("join-code-input")?.focus()}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C] text-sm font-medium transition cursor-pointer"
            >
              <Hash className="w-4 h-4" />
              Vào bằng mã
            </button>
          </div>

          <div className="space-y-1">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#949BA4] flex items-center justify-between">
              <span>Đang hoạt động</span>
              <span>{rooms.length}</span>
            </div>
            {rooms.length === 0 ? (
              <p className="px-2.5 py-1 text-xs text-[#6D6F78]">
                Chưa có phòng nào
              </p>
            ) : (
              rooms.map((room) => (
                <button
                  key={room.roomId}
                  type="button"
                  onClick={() => handleQuickJoin(room.roomId, room.roomName)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded text-[#949BA4] hover:text-[#DBDEE1] hover:bg-[#35373C] text-xs transition cursor-pointer"
                >
                  <span className="truncate flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 shrink-0 text-[#80848E]" />
                    <span className="truncate">{room.roomName}</span>
                  </span>
                  <span className="text-[11px] text-[#23A55A] font-medium shrink-0">
                    {room.memberCount}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Bottom User Profile Panel (Signature Discord!) */}
        <div className="h-[54px] bg-[#232428] px-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <UserAvatar name={displayUser} size="sm" online />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F2F3F5] truncate">
                {displayUser}
              </div>
              <div className="text-[10px] text-[#949BA4] truncate">
                {authUser ? `@${authUser.username}` : "Chế độ khách"}
              </div>
            </div>
          </div>

          {authUser ? (
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded hover:bg-[#35373C] text-[#B5BAC1] hover:text-[#F2F3F5] transition cursor-pointer"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="px-2 py-1 rounded bg-[#5865F2] hover:bg-[#4752C4] text-white text-[11px] font-medium transition cursor-pointer shrink-0"
            >
              Đăng nhập
            </button>
          )}
        </div>
      </aside>

      {/* 3. Main Discovery & Room Hub Area */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#313338]">
        {/* Top Bar */}
        <header className="h-12 px-4 border-b border-[#1F2023] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-5 h-5 text-[#80848E] shrink-0" />
            <h1 className="font-semibold text-[15px] text-[#F2F3F5] truncate">
              Phòng xem video & Thảo luận đồng bộ
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-[#23A55A]/15 text-[#23A55A] font-medium">
              <span className="w-2 h-2 rounded-full bg-[#23A55A] animate-pulse" />
              Đồng bộ thời gian thực
            </span>
            <div className="md:hidden">
              {authUser ? (
                <button
                  onClick={handleLogout}
                  className="px-2.5 py-1 rounded bg-[#2B2D31] text-xs text-[#DBDEE1] flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Thoát
                </button>
              ) : (
                <button
                  onClick={() => setAuthOpen(true)}
                  className="px-2.5 py-1 rounded bg-[#5865F2] text-xs text-white font-medium flex items-center gap-1 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Đăng nhập
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Welcome Banner */}
          <section className="rounded-xl bg-gradient-to-r from-[#5865F2] via-[#4752C4] to-[#7943E6] p-6 shadow-lg text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider bg-black/20 px-2.5 py-0.5 rounded-full">
                <Sparkles className="w-3.5 h-3.5" />
                Watch Party + Gemini AI
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Xem chung cùng bạn bè như đang ngồi cạnh nhau
              </h2>
              <p className="text-sm text-white/85">
                Tạo phòng trong 1 giây, đồng bộ Play/Pause/Tua video dưới 100ms,
                thả cảm xúc bay trên màn hình và tóm tắt hội thoại bằng AI.
              </p>
            </div>

            <div className="bg-[#1E1F22]/75 backdrop-blur-sm rounded-lg p-3.5 w-full lg:w-72 shrink-0 space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1]">
                Tên hiển thị của bạn
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="VD: Minh Quân (trống = ngẫu nhiên)"
                className="w-full px-3 py-2 rounded bg-[#1E1F22] border border-[#3F4147] text-sm text-[#F2F3F5] placeholder:text-[#6D6F78] focus:outline-none focus:border-[#5865F2]"
              />
            </div>
          </section>

          {/* Create & Join Action Cards */}
          <section className="grid md:grid-cols-2 gap-4">
            {/* Create Room */}
            <form
              onSubmit={handleCreateRoom}
              className="bg-[#2B2D31] rounded-xl p-5 border border-[#1F2023] space-y-3.5"
            >
              <div>
                <h3 className="text-base font-bold text-[#F2F3F5]">
                  Tạo phòng xem mới
                </h3>
                <p className="text-xs text-[#949BA4]">
                  Mở phòng riêng hoặc công khai và mời bạn bè bằng đường link.
                </p>
              </div>
              <input
                id="create-room-input"
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Tên phòng (VD: Xem phim tối thứ 7)"
                className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Lock className="w-3.5 h-3.5 text-[#6D6F78] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    placeholder="Mật khẩu (tùy chọn)"
                    className="w-full pl-8 pr-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded bg-[#5865F2] hover:bg-[#4752C4] text-white text-sm font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Tạo phòng
                </button>
              </div>
            </form>

            {/* Join Room */}
            <form
              onSubmit={handleJoinRoom}
              className="bg-[#2B2D31] rounded-xl p-5 border border-[#1F2023] flex flex-col justify-between space-y-3.5"
            >
              <div>
                <h3 className="text-base font-bold text-[#F2F3F5]">
                  Tham gia bằng mã phòng
                </h3>
                <p className="text-xs text-[#949BA4]">
                  Nhập mã phòng bạn bè vừa gửi để vào xem chung ngay lập tức.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  id="join-code-input"
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Nhập mã phòng (VD: abc123)"
                  className="flex-1 px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#23A55A]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded bg-[#23A55A] hover:bg-[#1A8245] text-white text-sm font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  Vào ngay
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="text-[11px] text-[#949BA4]">
                Hỗ trợ link YouTube, Bilibili và video `.mp4` trực tiếp.
              </div>
            </form>
          </section>

          {/* Active Public Rooms (Discord Discovery Style) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-[#B5BAC1] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#5865F2]" />
                Phòng đang hoạt động ({rooms.length})
              </h3>
              <button
                onClick={fetchRooms}
                className="text-xs text-[#B5BAC1] hover:text-white flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2B2D31] hover:bg-[#383A40] transition cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingRooms ? "animate-spin" : ""}`}
                />
                Làm mới
              </button>
            </div>

            {rooms.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#2B2D31] border border-[#1F2023] text-center space-y-1.5">
                <p className="text-sm font-medium text-[#DBDEE1]">
                  Chưa có phòng nào đang mở lúc này
                </p>
                <p className="text-xs text-[#949BA4]">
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
                    className="group rounded-xl bg-[#2B2D31] hover:bg-[#232428] border border-[#1F2023] overflow-hidden transition cursor-pointer flex flex-col justify-between shadow-sm hover:shadow-xl"
                  >
                    {/* Card Banner */}
                    <div
                      className={`h-20 bg-gradient-to-r ${
                        BANNER_GRADIENTS[idx % BANNER_GRADIENTS.length]
                      } p-3 flex items-start justify-between`}
                    >
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/40 text-white backdrop-blur-sm inline-flex items-center gap-1">
                        #{room.roomId}
                        {room.hasPassword && (
                          <Lock className="w-3 h-3 text-amber-300" />
                        )}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/45 text-white flex items-center gap-1.5 backdrop-blur-sm">
                        <span className="w-2 h-2 rounded-full bg-[#23A55A]" />
                        {room.memberCount} đang xem
                      </span>
                    </div>

                    <div className="p-4 space-y-3">
                      <div>
                        <h4 className="font-bold text-[#F2F3F5] group-hover:text-white truncate">
                          {room.roomName}
                        </h4>
                        <p className="text-xs text-[#949BA4] truncate mt-0.5">
                          {room.videoUrl}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-[#3F4147]/60 text-xs text-[#949BA4]">
                        <span className="flex items-center gap-1.5">
                          <UserAvatar name={room.hostName} size="sm" />
                          <span className="truncate max-w-[110px]">
                            {room.hostName}
                          </span>
                        </span>
                        <span className="text-[#949CF7] font-semibold inline-flex items-center gap-1">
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
