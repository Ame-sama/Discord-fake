import { useEffect, useRef, useState } from "react";
import { apiUrl } from "../lib/api";
import type { SubtitleCue } from "../types/watchParty";

const TTS_LANG_MAP: Record<string, string> = {
  vi: "vi-VN",
  en: "en-US",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
};

export type TtsVoiceOption = "hoaimy" | "namminh" | "google";

interface UseSubtitleTtsOptions {
  enabled: boolean;
  isPlaying: boolean;
  cues: SubtitleCue[];
  currentTime: number;
  targetLang: string;
  rate: number;
  voice?: TtsVoiceOption;
}

export function useSubtitleTts({
  enabled,
  isPlaying,
  cues,
  currentTime,
  targetLang,
  rate,
  voice = "hoaimy",
}: UseSubtitleTtsOptions) {
  const [supported] = useState(() => typeof window !== "undefined");
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const lastSpokenKeyRef = useRef<string>("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!supported) return;

    const stopAll = () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };

    if (!enabled || !isPlaying || cues.length === 0) {
      stopAll();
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

    stopAll();

    const speakWithBrowserFallback = () => {
      if (!("speechSynthesis" in window)) return;
      const bcpLang = TTS_LANG_MAP[targetLang] || "vi-VN";
      const langPrefix = bcpLang.split("-")[0].toLowerCase();
      const matchedVoice =
        voicesRef.current.find(
          (v) => v.lang.toLowerCase() === bcpLang.toLowerCase()
        ) ||
        voicesRef.current.find((v) =>
          v.lang.toLowerCase().startsWith(langPrefix)
        );

      if (!matchedVoice) return; // Never speak Vietnamese with an English voice!

      const utterance = new SpeechSynthesisUtterance(activeCue.translated);
      utterance.lang = bcpLang;
      utterance.rate = rate;
      utterance.voice = matchedVoice;
      window.speechSynthesis.speak(utterance);
    };

    // Prefer genuine cloud Vietnamese/target TTS audio stream so Chrome/Brave always speak true Vietnamese
    const textChunk = activeCue.translated.slice(0, 200);
    const ttsSrc = apiUrl(
      `/api/tts?lang=${encodeURIComponent(targetLang)}&voice=${encodeURIComponent(
        voice
      )}&text=${encodeURIComponent(textChunk)}`
    );

    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;
    audio.src = ttsSrc;
    audio.playbackRate = rate;
    audio.onerror = () => {
      speakWithBrowserFallback();
    };
    audio.play().catch(() => {
      speakWithBrowserFallback();
    });
  }, [supported, enabled, isPlaying, cues, currentTime, targetLang, rate, voice]);

  return { supported };
}
