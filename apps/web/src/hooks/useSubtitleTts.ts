import { useEffect, useRef, useState } from "react";
import { apiUrl } from "../lib/api";
import type { SubtitleCue } from "../types/watchParty";

export type TtsVoiceOption = "hoaimy" | "namminh" | "google";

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
  voice?: TtsVoiceOption;
}

const MAX_BLOB_CACHE = 45;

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
  const activeCueKeyRef = useRef<string>("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const latestStateRef = useRef({ enabled, isPlaying, currentTime, rate, voice });
  latestStateRef.current = { enabled, isPlaying, currentTime, rate, voice };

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
    const cache = blobCacheRef.current;
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, []);

  const fetchTtsBlobUrl = (
    textChunk: string,
    lang: string,
    selectedVoice: TtsVoiceOption
  ): Promise<string | null> => {
    const cacheKey = `${lang}:${selectedVoice}:${textChunk}`;
    const existing = blobCacheRef.current.get(cacheKey);
    if (existing) {
      return Promise.resolve(existing);
    }

    const pending = inFlightRef.current.get(cacheKey);
    if (pending) return pending;

    const url = apiUrl(
      `/api/tts?lang=${encodeURIComponent(lang)}&voice=${encodeURIComponent(
        selectedVoice
      )}&text=${encodeURIComponent(textChunk)}`
    );

    const req = fetch(url)
      .then(async (res) => {
        if (!res.ok) return null;
        const blob = await res.blob();
        if (blob.size === 0) return null;
        const objUrl = URL.createObjectURL(blob);

        if (blobCacheRef.current.size >= MAX_BLOB_CACHE) {
          const oldest = blobCacheRef.current.keys().next().value;
          if (oldest !== undefined) {
            const oldUrl = blobCacheRef.current.get(oldest);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            blobCacheRef.current.delete(oldest);
          }
        }
        blobCacheRef.current.set(cacheKey, objUrl);
        return objUrl;
      })
      .catch(() => null)
      .finally(() => {
        inFlightRef.current.delete(cacheKey);
      });

    inFlightRef.current.set(cacheKey, req);
    return req;
  };

  // Prefetch the next 3 upcoming subtitle lines so playback starts at 0ms latency
  useEffect(() => {
    if (!supported || !enabled || cues.length === 0) return;

    const nextIdx = cues.findIndex((c) => c.end >= currentTime);
    if (nextIdx === -1) return;

    const upcoming = cues.slice(nextIdx, nextIdx + 4);
    for (const cue of upcoming) {
      if (cue.translated) {
        void fetchTtsBlobUrl(cue.translated.slice(0, 200), targetLang, voice);
      }
    }
  }, [supported, enabled, cues, currentTime, targetLang, voice]);

  useEffect(() => {
    if (!supported) return;

    const stopAll = () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };

    if (!enabled || !isPlaying || cues.length === 0) {
      activeCueKeyRef.current = "";
      lastSpokenKeyRef.current = "";
      stopAll();
      return;
    }

    const activeCue = cues.find(
      (c) => currentTime >= c.start && currentTime <= c.end
    );
    if (!activeCue || !activeCue.translated) return;

    const cueKey = `${voice}:${activeCue.start}:${activeCue.translated}`;
    if (lastSpokenKeyRef.current === cueKey) return;
    lastSpokenKeyRef.current = cueKey;
    activeCueKeyRef.current = cueKey;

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

      if (!matchedVoice) return;

      const utterance = new SpeechSynthesisUtterance(activeCue.translated);
      utterance.lang = bcpLang;
      utterance.rate = rate;
      utterance.voice = matchedVoice;
      window.speechSynthesis.speak(utterance);
    };

    const textChunk = activeCue.translated.slice(0, 200);

    // If user is on Microsoft Edge (Windows), native HoaiMy/NamMinh voices are built-in at 0ms latency!
    if (
      targetLang === "vi" &&
      (voice === "hoaimy" || voice === "namminh") &&
      "speechSynthesis" in window
    ) {
      const targetToken = voice === "hoaimy" ? "hoaimy" : "namminh";
      const nativeEdgeVoice = voicesRef.current.find(
        (v) =>
          v.lang.toLowerCase().startsWith("vi") &&
          v.name.toLowerCase().includes(targetToken)
      );
      if (nativeEdgeVoice) {
        const utterance = new SpeechSynthesisUtterance(textChunk);
        utterance.lang = "vi-VN";
        utterance.voice = nativeEdgeVoice;
        const remainingWindow = Math.max(0.9, activeCue.end - currentTime);
        utterance.rate = Math.min(1.45, Math.max(rate, textChunk.length / (remainingWindow * 14)));
        window.speechSynthesis.speak(utterance);
        return;
      }
    }

    void fetchTtsBlobUrl(textChunk, targetLang, voice).then((blobUrl) => {
      if (activeCueKeyRef.current !== cueKey) return;
      const latest = latestStateRef.current;
      // Do not speak if paused/disabled/voice changed while waiting, or if video passed this cue
      if (!latest.enabled || !latest.isPlaying || latest.voice !== voice) return;
      if (latest.currentTime > activeCue.end + 0.35) return;

      if (!blobUrl) {
        speakWithBrowserFallback();
        return;
      }

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = blobUrl;

      const applyAdaptiveRate = () => {
        const remainingWindow = Math.max(0.9, activeCue.end - latestStateRef.current.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          const neededRate = audio.duration / remainingWindow;
          audio.playbackRate = Math.min(1.5, Math.max(rate, neededRate));
        } else {
          audio.playbackRate = rate;
        }
      };

      audio.onloadedmetadata = applyAdaptiveRate;
      applyAdaptiveRate();

      audio.onerror = () => {
        speakWithBrowserFallback();
      };
      audio.play().catch(() => {
        speakWithBrowserFallback();
      });
    });
  }, [supported, enabled, isPlaying, cues, currentTime, targetLang, rate, voice]);

  return { supported };
}
