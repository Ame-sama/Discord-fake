import { useState } from "react";
import { X } from "lucide-react";
import { apiUrl } from "../lib/api";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser, token: string) => void;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { username, password }
          : { username, displayName, password };

      const res = await fetch(apiUrl(endpoint), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Có lỗi xảy ra.");
        return;
      }

      localStorage.setItem("wp_token", data.token);
      localStorage.setItem("wp_user", JSON.stringify(data.user));
      localStorage.setItem("wp_nickname", data.user.displayName);
      onSuccess(data.user, data.token);
      onClose();
    } catch {
      setError("Không thể kết nối tới server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-[440px] bg-[#313338] rounded-lg p-6 shadow-2xl space-y-5 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded text-[#B5BAC1] hover:text-[#F2F3F5] hover:bg-[#3F4147] transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-1">
          <h3 className="text-xl font-bold text-[#F2F3F5]">
            {mode === "login" ? "Chào mừng trở lại!" : "Tạo tài khoản CineSync"}
          </h3>
          <p className="text-sm text-[#B5BAC1]">
            {mode === "login"
              ? "Rất vui được gặp lại bạn trong phòng xem!"
              : "Đăng ký để lưu lịch sử và giữ tên hiển thị riêng."}
          </p>
        </div>

        {error && (
          <div className="p-2.5 rounded bg-[#DA373C]/15 border border-[#DA373C]/40 text-xs text-[#FA777C]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
              Tên đăng nhập <span className="text-[#FA777C]">*</span>
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="minhquan"
              className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
            />
          </div>

          {mode === "register" && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                Tên hiển thị <span className="text-[#FA777C]">*</span>
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Minh Quân"
                className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
              Mật khẩu <span className="text-[#FA777C]">*</span>
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium transition cursor-pointer"
          >
            {loading
              ? "Đang xử lý..."
              : mode === "login"
              ? "Đăng nhập"
              : "Đăng ký"}
          </button>
        </form>

        <div className="text-xs text-[#949BA4]">
          {mode === "login" ? (
            <>
              Cần một tài khoản?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError("");
                }}
                className="text-[#00A8FC] hover:underline font-medium cursor-pointer"
              >
                Đăng ký
              </button>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                className="text-[#00A8FC] hover:underline font-medium cursor-pointer"
              >
                Đăng nhập
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
