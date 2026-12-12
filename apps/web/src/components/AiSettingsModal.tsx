import { useEffect, useState } from "react";
import { X, KeyRound, Eye, EyeOff, CheckCircle2, Trash2 } from "lucide-react";
import {
  loadUserAiConfig,
  saveUserAiConfig,
  type AiProvider,
  type UserAiConfig,
} from "../lib/aiKeys";

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

const PROVIDERS: Array<{ id: AiProvider; label: string; desc: string }> = [
  {
    id: "auto",
    label: "Tự động (Khuyên dùng)",
    desc: "Ưu tiên Gemini -> tự chuyển Groq / OpenRouter nếu 503",
  },
  {
    id: "gemini",
    label: "Google Gemini 3.8 Flash",
    desc: "Hỗ trợ dịch text, tóm tắt & nghe trực tiếp video",
  },
  {
    id: "groq",
    label: "Groq Llama 3.3 70B (Free)",
    desc: "Siêu nhanh (<1s), rất ít khi bị quá tải 503",
  },
  {
    id: "openrouter",
    label: "OpenRouter Free (Llama 3.3)",
    desc: "Model miễn phí dự phòng ổn định",
  },
];

export function AiSettingsModal({
  isOpen,
  onClose,
  onSaved,
}: AiSettingsModalProps) {
  const [config, setConfig] = useState<UserAiConfig>(() => loadUserAiConfig());
  const [showKeys, setShowKeys] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(loadUserAiConfig());
    setSavedNotice(false);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateConfig = (updater: (prev: UserAiConfig) => UserAiConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      saveUserAiConfig(next);
      onSaved?.();
      return next;
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveUserAiConfig(config);
    setSavedNotice(true);
    onSaved?.();
    window.setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleClear = () => {
    const empty: UserAiConfig = {
      provider: "auto",
      geminiKey: "",
      groqKey: "",
      openrouterKey: "",
    };
    setConfig(empty);
    saveUserAiConfig(empty);
    onSaved?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[480px] bg-[#18181B] border border-white/[0.08] rounded-2xl p-6 shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto animate-modal-in">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cài đặt API Key"
          className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3
              id="ai-settings-title"
              className="text-lg font-bold text-[#FAFAFA]"
            >
              API Key Cá Nhân & Model AI
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Ưu tiên dùng key của bạn trước key mặc định của server.
            </p>
          </div>
        </div>

        {savedNotice && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Đã lưu cấu hình AI cá nhân!
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* Provider Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#D4D4D8]">
              Chọn Model AI ưu tiên
            </label>
            <div className="grid gap-2">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateConfig((c) => ({ ...c, provider: p.id }))}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    config.provider === p.id
                      ? "bg-rose-500/15 border-rose-500/40 text-[#FAFAFA]"
                      : "bg-[#111114] border-white/[0.07] text-[#D4D4D8] hover:border-white/[0.15]"
                  }`}
                >
                  <div className="text-xs font-bold">{p.label}</div>
                  <div className="text-[11px] text-[#A1A1AA] mt-0.5">
                    {p.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Keys */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#D4D4D8]">
                Nhập API Key riêng (không bắt buộc)
              </span>
              <button
                type="button"
                onClick={() => setShowKeys((s) => !s)}
                className="text-xs text-[#A1A1AA] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                {showKeys ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" /> Ẩn key
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Hiện key
                  </>
                )}
              </button>
            </div>

            <div>
              <label
                htmlFor="byok-gemini"
                className="block text-[11px] text-[#A1A1AA] mb-1"
              >
                Gemini API Key (Free tại aistudio.google.com)
              </label>
              <input
                id="byok-gemini"
                type={showKeys ? "text" : "password"}
                value={config.geminiKey}
                onChange={(e) =>
                  updateConfig((c) => ({ ...c, geminiKey: e.target.value }))
                }
                placeholder="AIzaSy... (để trống = dùng key server)"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs font-mono text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500"
              />
            </div>

            <div>
              <label
                htmlFor="byok-groq"
                className="block text-[11px] text-[#A1A1AA] mb-1"
              >
                Groq API Key (Free tại console.groq.com)
              </label>
              <input
                id="byok-groq"
                type={showKeys ? "text" : "password"}
                value={config.groqKey}
                onChange={(e) =>
                  updateConfig((c) => ({ ...c, groqKey: e.target.value }))
                }
                placeholder="gsk_..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs font-mono text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500"
              />
            </div>

            <div>
              <label
                htmlFor="byok-openrouter"
                className="block text-[11px] text-[#A1A1AA] mb-1"
              >
                OpenRouter API Key (Free tại openrouter.ai)
              </label>
              <input
                id="byok-openrouter"
                type={showKeys ? "text" : "password"}
                value={config.openrouterKey}
                onChange={(e) =>
                  updateConfig((c) => ({ ...c, openrouterKey: e.target.value }))
                }
                placeholder="sk-or-v1-..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs font-mono text-[#FAFAFA] placeholder:text-[#71717A] focus:border-rose-500"
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClear}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-xs font-semibold text-[#D4D4D8] flex items-center gap-1.5 cursor-pointer"
              title="Xóa toàn bộ key cá nhân"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa key
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer shadow-lg shadow-rose-500/20"
            >
              Lưu cấu hình AI
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
