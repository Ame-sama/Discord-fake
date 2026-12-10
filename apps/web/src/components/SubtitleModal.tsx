import { useEffect, useRef, useState } from "react";
import {
  X,
  Subtitles,
  Sparkles,
  Upload,
  Mic,
  MicOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { apiUrl } from "../lib/api";
import type { VideoType } from "../types/watchParty";

interface SubtitleModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  videoType: VideoType;
  subtitleEnabled: boolean;
  bilingual: boolean;
  targetLang: string;
  cueCount: number;
  liveSpeechActive: boolean;
  liveSpeechLang: string;
  onToggleEnabled: () => void;
  onToggleBilingual: () => void;
  onChangeTargetLang: (lang: string) => void;
  onChangeLiveSpeechLang: (lang: string) => void;
  onToggleLiveSpeech: () => void;
}

const TARGET_LANGUAGES = [
  { code: "vi", label: "Tiếng Việt" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語 (Nhật)" },
  { code: "ko", label: "한국어 (Hàn)" },
  { code: "zh", label: "中文 (Trung)" },
];

const SPEECH_RECOG_LANGS = [
  { code: "en-US", label: "English (US)" },
  { code: "vi-VN", label: "Tiếng Việt" },
  { code: "ja-JP", label: "日本語 (Nhật)" },
  { code: "zh-CN", label: "中文 (Trung)" },
  { code: "ko-KR", label: "한국어 (Hàn)" },
];

export function SubtitleModal({
  isOpen,
  onClose,
  roomId,
  videoType,
  subtitleEnabled,
  bilingual,
  targetLang,
  cueCount,
  liveSpeechActive,
  liveSpeechLang,
  onToggleEnabled,
  onToggleBilingual,
  onChangeTargetLang,
  onChangeLiveSpeechLang,
  onToggleLiveSpeech,
}: SubtitleModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loadingYt, setLoadingYt] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFetchYouTube = async () => {
    setLoadingYt(true);
    setStatusMsg(null);
    try {
      const res = await fetch(
        apiUrl(`/api/rooms/${roomId}/subtitles/youtube`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetLang }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Lỗi lấy phụ đề." });
        return;
      }
      if (!subtitleEnabled) onToggleEnabled();
      setStatusMsg({
        type: "ok",
        text: `Đã dịch ${data.count} dòng phụ đề bằng ${data.provider} cho cả phòng!`,
      });
    } catch {
      setStatusMsg({
        type: "err",
        text: "Không thể kết nối tới server để tạo phụ đề.",
      });
    } finally {
      setLoadingYt(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadingFile(true);
    setStatusMsg(null);
    try {
      const content = await file.text();
      const res = await fetch(
        apiUrl(`/api/rooms/${roomId}/subtitles/upload`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, targetLang }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({
          type: "err",
          text: data.error || "Lỗi đọc file phụ đề.",
        });
        return;
      }
      if (!subtitleEnabled) onToggleEnabled();
      setStatusMsg({
        type: "ok",
        text: `Đã nạp & dịch ${data.count} dòng từ "${file.name}" (${data.provider})!`,
      });
    } catch {
      setStatusMsg({ type: "err", text: "Không thể tải lên file phụ đề." });
    } finally {
      setLoadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subtitle-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[480px] bg-[#18181B] border border-white/[0.08] rounded-2xl p-6 shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto animate-modal-in">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cài đặt phụ đề"
          className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
            <Subtitles className="w-5 h-5" />
          </div>
          <div>
            <h3
              id="subtitle-modal-title"
              className="text-lg font-bold text-[#FAFAFA]"
            >
              Phụ đề AI Thời Gian Thực
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Lớp phụ đề riêng của web cho YouTube, Bilibili & MP4 ({cueCount}{" "}
              dòng đã nạp)
            </p>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              statusMsg.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            {statusMsg.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Display Toggles */}
        <div className="p-3.5 rounded-xl bg-[#09090B] border border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FAFAFA]">
              Hiển thị phụ đề AI trên video
            </span>
            <button
              type="button"
              onClick={onToggleEnabled}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                subtitleEnabled
                  ? "bg-emerald-600 text-white"
                  : "bg-[#27272A] text-[#A1A1AA]"
              }`}
            >
              {subtitleEnabled ? "ĐANG BẬT" : "ĐANG TẮT"}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-[#A1A1AA]">
              Hiển thị song ngữ (Bản dịch + Câu gốc)
            </span>
            <button
              type="button"
              onClick={onToggleBilingual}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                bilingual
                  ? "bg-rose-600 text-white"
                  : "bg-[#27272A] text-[#A1A1AA]"
              }`}
            >
              {bilingual ? "Bật" : "Tắt"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="sub-target-lang"
              className="text-xs text-[#A1A1AA] shrink-0"
            >
              Dịch sang ngôn ngữ:
            </label>
            <select
              id="sub-target-lang"
              value={targetLang}
              onChange={(e) => onChangeTargetLang(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#18181B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none focus:border-rose-500"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Source 1: Auto AI Transcribe & Translate (YouTube & MP4) */}
        <div className="p-4 rounded-xl bg-[#111114] border border-white/[0.07] space-y-2.5">
          <div className="text-xs font-bold text-[#FAFAFA] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-rose-400" />
            1. AI tự động nghe, tạo & dịch phụ đề (YouTube & MP4)
          </div>
          <p className="text-[11px] text-[#A1A1AA]">
            Nếu video có sẵn phụ đề sẽ dịch ngay; nếu{" "}
            <strong className="text-[#FAFAFA]">video không có phụ đề</strong>,
            Gemini 3.8 Flash sẽ tự nghe lời thoại, tạo mốc thời gian và dịch
            cho cả phòng.
          </p>
          <button
            type="button"
            disabled={loadingYt || videoType === "bilibili"}
            onClick={handleFetchYouTube}
            className="w-full min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {loadingYt && <Loader2 className="w-4 h-4 animate-spin" />}
            {videoType === "bilibili"
              ? "Bilibili dùng mục 2 (.srt/.vtt) hoặc mục 3 (Live AI)"
              : loadingYt
              ? "AI đang nghe video & dịch phụ đề..."
              : "Tạo & dịch phụ đề AI cho video này"}
          </button>
        </div>

        {/* Source 2: Upload .SRT / .VTT (YouTube, Bilibili, MP4) */}
        <div className="p-4 rounded-xl bg-[#111114] border border-white/[0.07] space-y-2.5">
          <div className="text-xs font-bold text-[#FAFAFA] flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-amber-400" />
            2. Tải file phụ đề (.SRT / .VTT) — YouTube, Bilibili, MP4
          </div>
          <p className="text-[11px] text-[#A1A1AA]">
            Tải file phụ đề bất kỳ ngôn ngữ nào, AI sẽ dịch toàn bộ và đồng bộ
            thời gian phát cho mọi người.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={loadingFile}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[40px] rounded-xl bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-50 text-[#FAFAFA] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {loadingFile && <Loader2 className="w-4 h-4 animate-spin" />}
            {loadingFile ? "Đang dịch file phụ đề..." : "Chọn file .srt hoặc .vtt"}
          </button>
        </div>

        {/* Source 3: Live Speech-to-Text + AI Translate */}
        <div className="p-4 rounded-xl bg-[#111114] border border-white/[0.07] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#FAFAFA] flex items-center gap-1.5">
              <Mic className="w-4 h-4 text-emerald-400" />
              3. Dịch giọng nói trực tiếp (Live AI)
            </span>
            <select
              aria-label="Ngôn ngữ giọng nói đầu vào"
              value={liveSpeechLang}
              onChange={(e) => onChangeLiveSpeechLang(e.target.value)}
              className="px-2 py-1 rounded-md bg-[#18181B] border border-white/[0.1] text-[11px] text-[#FAFAFA]"
            >
              {SPEECH_RECOG_LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  Nghe: {l.label}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-[#A1A1AA]">
            Nghe âm thanh qua Micro theo thời gian thực, dịch tức thì bằng
            Gemini AI và phát phụ đề lên màn hình cả phòng (hỗ trợ YouTube,
            Bilibili & MP4).
          </p>
          <button
            type="button"
            onClick={onToggleLiveSpeech}
            className={`w-full min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
              liveSpeechActive
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "bg-emerald-600 hover:bg-emerald-500 text-white"
            }`}
          >
            {liveSpeechActive ? (
              <>
                <MicOff className="w-4 h-4" />
                Dừng nhận diện giọng nói Live
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                Bắt đầu dịch giọng nói Live
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
