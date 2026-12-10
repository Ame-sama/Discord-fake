import { useEffect, useRef, useState } from "react";
import type { SubtitleCue } from "../types/watchParty";

const TTS_LANG_MAP: Record<string, string> = {
  vi: "vi-VN",
  en: "en-US",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
};

interface UseSubtitleTtsOptions {
  enabled: boolean;
  isPlaying: boolean;
  cues: SubtitleCue[];
  currentTime: number;
  targetLang: string;
  rate: number;
}

export function useSubtitleTts({
  enabled,
  isPlaying,
  cues,
  currentTime,
  targetLang,
  rate,
}: UseSubtitleTtsOptions) {
  const [supported] = useState(
    () => typeof window !== "undefined" && "speechSynthesis" in window
  );
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const lastSpokenKeyRef = useRef<string>("");

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  useEffect(() => {
    if (!supported) return;
    if (!enabled || !isPlaying || cues.length === 0) {
      window.speechSynthesis.cancel();
      if (!enabled) lastSpokenKeyRef.current = "";
      return;
    }

    const activeCue = cues.find(
      (c) => currentTime >= c.start && currentTime <= c.end
    );
    if (!activeCue || !activeCue.translated) return;

    const cueKey = `${activeCue.start}:${activeCue.translated}`;
    if (lastSpokenKeyRef.current === cueKey) return;
    lastSpokenKeyRef.current = cueKey;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(activeCue.translated);
    const bcpLang = TTS_LANG_MAP[targetLang] || "vi-VN";
    utterance.lang = bcpLang;
    utterance.rate = rate;

    const langPrefix = bcpLang.split("-")[0].toLowerCase();
    const matchedVoice =
      voicesRef.current.find((v) => v.lang.toLowerCase() === bcpLang.toLowerCase()) ||
      voicesRef.current.find((v) =>
        v.lang.toLowerCase().startsWith(langPrefix)
      );
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    window.speechSynthesis.speak(utterance);
  }, [supported, enabled, isPlaying, cues, currentTime, targetLang, rate]);

  return { supported };
}
