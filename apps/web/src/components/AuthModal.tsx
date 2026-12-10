import { useEffect, useRef, useState } from "react";
import {
  X,
  Eye,
  EyeOff,
  MailCheck,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Tv,
  ShieldCheck,
} from "lucide-react";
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

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!pw) return { score: 0, label: "", color: "bg-white/10" };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 8) score += 1;
  if (/[0-9]/.test(pw) && /[a-zA-Z]/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw) || /[A-Z]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, label: "Yếu", color: "bg-[#EF4444]" };
  if (score === 2)
    return { score: 2, label: "Trung bình", color: "bg-[#F59E0B]" };
  if (score === 3)
    return { score: 3, label: "Khá mạnh", color: "bg-[#3B82F6]" };
  return { score: 4, label: "Rất mạnh", color: "bg-[#22C55E]" };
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
  const [otpDigits, setOtpDigits] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [devCodeHint, setDevCodeHint] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const otpCode = otpDigits.join("");
  const passwordStrength = getPasswordStrength(password);
  const passwordMismatch =
    mode === "register" &&
    confirmPassword.length > 0 &&
    password !== confirmPassword;

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError("");
    setInfo("");
  };

  const completeAuth = (user: AuthUser, token: string) => {
    localStorage.setItem("wp_token", token);
    localStorage.setItem("wp_user", JSON.stringify(user));
    localStorage.setItem("wp_nickname", user.displayName);
    onSuccess(user, token);
    onClose();
  };

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      const next = [...otpDigits];
      next[index] = "";
      setOtpDigits(next);
      return;
    }

    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      chars.forEach((ch, i) => {
        next[i] = ch;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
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
            setOtpDigits(["", "", "", "", "", ""]);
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
        setOtpDigits(["", "", "", "", "", ""]);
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
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[450px] bg-[#18181B] border border-white/[0.08] rounded-2xl p-6 shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto animate-modal-in">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
          className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        {mode === "verify" ? (
          <div className="text-center space-y-2 pt-1">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <MailCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3
              id="auth-modal-title"
              className="text-xl font-bold text-[#FAFAFA]"
            >
              Xác nhận địa chỉ Email
            </h3>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Nhập mã OTP 6 chữ số đã được gửi tới{" "}
              <strong className="text-[#FAFAFA]">{verifyEmail}</strong>
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center text-white shadow-lg shadow-rose-500/25">
                <Tv className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="auth-modal-title"
                  className="text-lg font-bold text-[#FAFAFA]"
                >
                  {mode === "login"
                    ? "Chào mừng trở lại"
                    : "Tạo tài khoản mới"}
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  {mode === "login"
                    ? "Đăng nhập để tiếp tục vào phòng chiếu chung."
                    : "Xác thực qua email để bảo vệ tài khoản của bạn."}
                </p>
              </div>
            </div>

            {/* Segmented Mode Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#09090B] border border-white/[0.06]">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  mode === "login"
                    ? "bg-[#27272A] text-[#FAFAFA] shadow-sm"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => switchMode("register")}
                className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  mode === "register"
                    ? "bg-[#27272A] text-[#FAFAFA] shadow-sm"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Đăng ký
              </button>
            </div>
          </div>
        )}

        {/* Alerts */}
        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="p-3 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#22C55E]" />
            <span>{info}</span>
          </div>
        )}

        {mode === "verify" && devCodeHint && (
          <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FCD34D] text-center">
            Mã xác nhận dự phòng:{" "}
            <strong className="font-mono text-sm tracking-widest">
              {devCodeHint}
            </strong>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "verify" ? (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#A1A7B3] text-center">
                  Mã xác nhận 6 chữ số
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      autoFocus={idx === 0}
                      aria-label={`Chữ số OTP thứ ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="h-12 rounded-xl bg-[#16181C] border border-white/[0.1] text-center font-mono text-lg font-bold text-[#F3F4F6] focus:border-[#5865F2] transition"
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length < 6}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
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
                  className="text-[#A1A7B3] hover:text-[#F3F4F6] inline-flex items-center gap-1.5 py-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Đổi email khác
                </button>
                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={handleResend}
                  className="text-[#818CF8] hover:text-[#A5B4FC] disabled:text-[#6B7280] inline-flex items-center gap-1.5 py-1 font-medium cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {resendCooldown > 0
                    ? `Gửi lại (${resendCooldown}s)`
                    : "Gửi lại mã"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-semibold text-[#D1D5DB] mb-1.5"
                >
                  {mode === "login"
                    ? "Tên đăng nhập hoặc Email"
                    : "Tên đăng nhập"}{" "}
                  <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    mode === "login" ? "minhquan hoặc email@..." : "minhquan"
                  }
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
                />
              </div>

              {mode === "register" && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-[#D1D5DB] mb-1.5"
                    >
                      Email xác nhận <span className="text-[#EF4444]">*</span>
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ban@gmail.com"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-display-name"
                      className="block text-xs font-semibold text-[#D1D5DB] mb-1.5"
                    >
                      Tên hiển thị <span className="text-[#EF4444]">*</span>
                    </label>
                    <input
                      id="auth-display-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Minh Quân"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#D1D5DB]"
                  >
                    Mật khẩu <span className="text-[#EF4444]">*</span>
                  </label>
                  {mode === "register" && passwordStrength.label && (
                    <span className="text-[11px] font-medium text-[#A1A7B3]">
                      Độ mạnh:{" "}
                      <strong className="text-[#F3F4F6]">
                        {passwordStrength.label}
                      </strong>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "register" ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "register" ? "Ít nhất 6 ký tự" : "••••••••"
                    }
                    className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[#16181C] border border-white/[0.08] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#5865F2] transition"
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                    }
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.06] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* 4-bar Password Strength Meter */}
                {mode === "register" && password.length > 0 && (
                  <div className="grid grid-cols-4 gap-1.5 mt-2">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`h-1 rounded-full transition-all ${
                          passwordStrength.score >= step
                            ? passwordStrength.color
                            : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {mode === "register" && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-semibold text-[#D1D5DB] mb-1.5"
                  >
                    Xác nhận mật khẩu <span className="text-[#EF4444]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      className={`w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[#16181C] border text-sm text-[#F3F4F6] placeholder:text-[#6B7280] transition ${
                        passwordMismatch
                          ? "border-[#EF4444] focus:border-[#EF4444]"
                          : "border-white/[0.08] focus:border-[#5865F2]"
                      }`}
                    />
                    <button
                      type="button"
                      aria-label={
                        showConfirmPassword
                          ? "Ẩn mật khẩu xác nhận"
                          : "Hiện mật khẩu xác nhận"
                      }
                      onClick={() => setShowConfirmPassword((s) => !s)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A7B3] hover:text-[#F3F4F6] hover:bg-white/[0.06] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {passwordMismatch && (
                    <p className="text-xs text-[#FCA5A5] mt-1.5">
                      Mật khẩu xác nhận chưa khớp.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || passwordMismatch}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20 transition cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading
                  ? "Đang xử lý..."
                  : mode === "login"
                  ? "Đăng nhập ngay"
                  : "Gửi mã xác nhận Email"}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#A1A7B3] pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>Dữ liệu được mã hóa an toàn với bcrypt & JWT</span>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
