import { useEffect, useState } from "react";
import { X, Eye, EyeOff, MailCheck, ArrowLeft, RefreshCw } from "lucide-react";
import { apiUrl } from "../lib/api";

export interface AuthUser {
  id: string;
  username: string;
  email?: string;
  displayName: string;
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser, token: string) => void;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [verifyEmail, setVerifyEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [devCodeHint, setDevCodeHint] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const passwordMismatch =
    mode === "register" &&
    confirmPassword.length > 0 &&
    password !== confirmPassword;

  const completeAuth = (user: AuthUser, token: string) => {
    localStorage.setItem("wp_token", token);
    localStorage.setItem("wp_user", JSON.stringify(user));
    localStorage.setItem("wp_nickname", user.displayName);
    onSuccess(user, token);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (mode === "register") {
      if (password.length < 6) {
        setError("Mật khẩu phải có ít nhất 6 ký tự.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Mật khẩu xác nhận không khớp.");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const res = await fetch(apiUrl("/api/auth/login"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: username, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.requiresVerification && data.email) {
            setVerifyEmail(data.email);
            setMode("verify");
            setInfo("Tài khoản chưa xác nhận email. Vui lòng nhập mã OTP.");
            return;
          }
          setError(data.error || "Đăng nhập thất bại.");
          return;
        }
        completeAuth(data.user, data.token);
      } else if (mode === "register") {
        const res = await fetch(apiUrl("/api/auth/register"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username,
            email,
            displayName,
            password,
            confirmPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Đăng ký thất bại.");
          return;
        }
        setVerifyEmail(data.email);
        setDevCodeHint(data.devCode || "");
        setInfo(data.message || "Vui lòng kiểm tra email để lấy mã xác nhận.");
        setResendCooldown(60);
        setMode("verify");
      } else if (mode === "verify") {
        const res = await fetch(apiUrl("/api/auth/verify-email"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: verifyEmail, code: otpCode }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Mã xác nhận không đúng.");
          return;
        }
        completeAuth(data.user, data.token);
      }
    } catch {
      setError("Không thể kết nối tới server.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || !verifyEmail) return;
    setError("");
    setInfo("");
    try {
      const res = await fetch(apiUrl("/api/auth/resend-code"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: verifyEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể gửi lại mã.");
        return;
      }
      setDevCodeHint(data.devCode || "");
      setInfo(data.message || "Đã gửi lại mã mới.");
      setResendCooldown(60);
    } catch {
      setError("Không thể kết nối tới server.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-[440px] bg-[#313338] rounded-lg p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded text-[#B5BAC1] hover:text-[#F2F3F5] hover:bg-[#3F4147] transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {mode === "verify" ? (
          <div className="text-center space-y-1.5">
            <div className="w-12 h-12 rounded-full bg-[#5865F2]/20 text-[#949CF7] flex items-center justify-center mx-auto mb-2">
              <MailCheck className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-[#F2F3F5]">
              Xác nhận địa chỉ Email
            </h3>
            <p className="text-xs text-[#B5BAC1]">
              Nhập mã 6 chữ số đã gửi tới{" "}
              <strong className="text-[#F2F3F5]">{verifyEmail}</strong>
            </p>
          </div>
        ) : (
          <div className="text-center space-y-1">
            <h3 className="text-xl font-bold text-[#F2F3F5]">
              {mode === "login"
                ? "Chào mừng trở lại!"
                : "Tạo tài khoản CineSync"}
            </h3>
            <p className="text-xs text-[#B5BAC1]">
              {mode === "login"
                ? "Rất vui được gặp lại bạn trong phòng xem!"
                : "Đăng ký với email để bảo vệ tài khoản của bạn."}
            </p>
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded bg-[#DA373C]/15 border border-[#DA373C]/40 text-xs text-[#FA777C]">
            {error}
          </div>
        )}

        {info && (
          <div className="p-2.5 rounded bg-[#23A55A]/15 border border-[#23A55A]/40 text-xs text-[#6CE09A]">
            {info}
          </div>
        )}

        {mode === "verify" && devCodeHint && (
          <div className="p-2.5 rounded bg-[#F0B232]/15 border border-[#F0B232]/40 text-xs text-[#F0B232] text-center">
            Server chưa cấu hình SMTP — Mã test của bạn là:{" "}
            <strong className="font-mono text-sm tracking-widest">
              {devCodeHint}
            </strong>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "verify" ? (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                  Mã xác nhận (6 chữ số)
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-full px-3 py-2.5 rounded bg-[#1E1F22] text-center font-mono text-lg tracking-[0.4em] text-[#F2F3F5] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length < 6}
                className="w-full py-2.5 rounded bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium transition cursor-pointer"
              >
                {loading ? "Đang xác nhận..." : "Xác nhận & Đăng nhập"}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError("");
                    setInfo("");
                  }}
                  className="text-[#B5BAC1] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Sửa email
                </button>
                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={handleResend}
                  className="text-[#00A8FC] hover:underline disabled:text-[#6D6F78] disabled:no-underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {resendCooldown > 0
                    ? `Gửi lại (${resendCooldown}s)`
                    : "Gửi lại mã"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1">
                  {mode === "login"
                    ? "Tên đăng nhập hoặc Email"
                    : "Tên đăng nhập"}{" "}
                  <span className="text-[#FA777C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    mode === "login" ? "minhquan hoặc email@..." : "minhquan"
                  }
                  className="w-full px-3 py-2 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                />
              </div>

              {mode === "register" && (
                <>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1">
                      Email xác nhận <span className="text-[#FA777C]">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ban@gmail.com"
                      className="w-full px-3 py-2 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1">
                      Tên hiển thị <span className="text-[#FA777C]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Minh Quân"
                      className="w-full px-3 py-2 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1">
                  Mật khẩu <span className="text-[#FA777C]">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "register" ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "register" ? "Ít nhất 6 ký tự" : "••••••••"
                    }
                    className="w-full pl-3 pr-10 py-2 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#949BA4] hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {mode === "register" && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#B5BAC1] mb-1">
                    Xác nhận mật khẩu <span className="text-[#FA777C]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      className={`w-full pl-3 pr-10 py-2 rounded bg-[#1E1F22] text-sm text-[#DBDEE1] placeholder:text-[#6D6F78] focus:outline-none focus:ring-2 ${
                        passwordMismatch
                          ? "ring-2 ring-[#DA373C]"
                          : "focus:ring-[#5865F2]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#949BA4] hover:text-white cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {passwordMismatch && (
                    <p className="text-[11px] text-[#FA777C] mt-1">
                      Mật khẩu xác nhận chưa khớp.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || passwordMismatch}
                className="w-full py-2.5 rounded bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium transition cursor-pointer"
              >
                {loading
                  ? "Đang xử lý..."
                  : mode === "login"
                  ? "Đăng nhập"
                  : "Tiếp tục (Gửi mã xác nhận)"}
              </button>
            </>
          )}
        </form>

        {mode !== "verify" && (
          <div className="text-xs text-[#949BA4]">
            {mode === "login" ? (
              <>
                Cần một tài khoản?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError("");
                    setInfo("");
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
                    setInfo("");
                  }}
                  className="text-[#00A8FC] hover:underline font-medium cursor-pointer"
                >
                  Đăng nhập
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
