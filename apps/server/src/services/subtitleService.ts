import type { AiKeyConfig } from "./aiClient.js";

export interface SubtitleCue {
  start: number;
  end: number;
  original: string;
  translated: string;
}

interface RawCue {
  start: number;
  end: number;
  text: string;
}

const LANG_LABELS: Record<string, string> = {
  vi: "Tiếng Việt",
  en: "English",
  ja: "日本語 (Japanese)",
  ko: "한국어 (Korean)",
  zh: "中文 (Chinese)",
};

const GEMINI_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
];

async function fetchGeminiWithRetry(
  geminiKey: string,
  payload: Record<string, unknown>
): Promise<{ res: Response; modelUsed: string }> {
  let lastRes: Response | null = null;
  let lastModel = GEMINI_FALLBACK_MODELS[0];

  for (const model of GEMINI_FALLBACK_MODELS) {
    lastModel = model;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      lastRes = res;
      if (res.ok) {
        return { res, modelUsed: model };
      }
      // Rotate to next model on 503 (overload), 429 (quota), or 404 (unavailable)
      if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
        return { res, modelUsed: model };
      }
      console.warn(`[Gemini] ${model} trả ${res.status}, chuyển sang model dự phòng...`);
    } catch {
      // Try next model
    }
  }
  return { res: lastRes!, modelUsed: lastModel };
}

function parseTimestampToSec(ts: string): number {
  const clean = ts.trim().replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

export function parseSrtOrVtt(raw: string): RawCue[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const blocks = normalized.split(/\n{2,}/);
  const cues: RawCue[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim());
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx === -1) continue;

    const [startStr, endStr] = lines[timeIdx].split("-->").map((s) => s.trim().split(" ")[0]);
    const start = parseTimestampToSec(startStr);
    const end = parseTimestampToSec(endStr);
    const text = lines
      .slice(timeIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();

    if (text && end > start) {
      cues.push({ start, end, text });
    }
  }
  return cues;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\n+/g, " ")
    .trim();
}

function parseYouTubeXml(xml: string): RawCue[] {
  const cues: RawCue[] = [];
  // Format 1: <text start="1.23" dur="2.34">Hello</text>
  const textRegex = /<text\s+start="([\d.]+)"(?:\s+dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = textRegex.exec(xml)) !== null) {
    const start = parseFloat(match[1]);
    const dur = match[2] ? parseFloat(match[2]) : 2.5;
    const text = decodeHtmlEntities(match[3].replace(/<[^>]+>/g, ""));
    if (text && !Number.isNaN(start)) {
      cues.push({ start, end: start + dur, text });
    }
  }
  if (cues.length > 0) return cues;

  // Format 2: <p t="1230" d="2340">...</p> (srv3)
  const pRegex = /<p\s+t="(\d+)"(?:\s+d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
  while ((match = pRegex.exec(xml)) !== null) {
    const start = parseInt(match[1], 10) / 1000;
    const dur = match[2] ? parseInt(match[2], 10) / 1000 : 2.5;
    const text = decodeHtmlEntities(match[3].replace(/<[^>]+>/g, ""));
    if (text && !Number.isNaN(start)) {
      cues.push({ start, end: start + dur, text });
    }
  }
  return cues;
}

export async function fetchYouTubeCaptions(videoId: string): Promise<RawCue[]> {
  try {
    let tracks: Array<{
      baseUrl: string;
      languageCode: string;
      kind?: string;
    }> = [];

    // 1. Try YouTube InnerTube player API (IOS then ANDROID)
    const clients = [
      {
        clientName: "IOS",
        clientVersion: "19.29.1",
        deviceMake: "Apple",
        deviceModel: "iPhone16,2",
        hl: "en",
      },
      {
        clientName: "ANDROID",
        clientVersion: "19.09.37",
        androidSdkVersion: 30,
        hl: "en",
      },
    ];

    for (const client of clients) {
      if (tracks.length > 0) break;
      try {
        const ytRes = await fetch(
          "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              videoId,
              context: { client },
            }),
          }
        );
        if (ytRes.ok) {
          const ytJson = (await ytRes.json()) as {
            captions?: {
              playerCaptionsTracklistRenderer?: {
                captionTracks?: Array<{
                  baseUrl: string;
                  languageCode: string;
                  kind?: string;
                }>;
              };
            };
          };
          tracks =
            ytJson.captions?.playerCaptionsTracklistRenderer?.captionTracks ||
            [];
        }
      } catch {
        // Try next client
      }
    }

    // 2. Fallback: scrape watch page HTML
    if (tracks.length === 0) {
      const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9,vi;q=0.8",
        },
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const marker = '"captionTracks":';
        const idx = html.indexOf(marker);
        if (idx !== -1) {
          const after = html.slice(idx + marker.length);
          let depth = 0;
          let endIdx = -1;
          for (let i = 0; i < after.length; i++) {
            if (after[i] === "[") depth++;
            else if (after[i] === "]") {
              depth--;
              if (depth === 0) {
                endIdx = i + 1;
                break;
              }
            }
          }
          if (endIdx !== -1) {
            tracks = JSON.parse(after.slice(0, endIdx));
          }
        }
      }
    }

    if (!tracks || tracks.length === 0) return [];

    // Prefer manual captions, then English/Vietnamese/first available
    const preferred =
      tracks.find((t) => t.kind !== "asr" && t.languageCode === "en") ||
      tracks.find((t) => t.kind !== "asr") ||
      tracks.find((t) => t.languageCode === "en") ||
      tracks[0];

    // Try XML first (most reliable), then json3 safely
    const xmlRes = await fetch(preferred.baseUrl);
    if (xmlRes.ok) {
      const xmlText = await xmlRes.text();
      if (xmlText) {
        const xmlCues = parseYouTubeXml(xmlText);
        if (xmlCues.length > 0) return xmlCues;
      }
    }

    const capRes = await fetch(`${preferred.baseUrl}&fmt=json3`);
    if (!capRes.ok) return [];
    const rawBody = await capRes.text();
    if (!rawBody) return [];

    const capJson = JSON.parse(rawBody) as {
      events?: Array<{
        tStartMs?: number;
        dDurationMs?: number;
        segs?: Array<{ utf8?: string }>;
      }>;
    };

    const cues: RawCue[] = [];
    for (const ev of capJson.events || []) {
      if (typeof ev.tStartMs !== "number" || !ev.segs) continue;
      const text = ev.segs
        .map((s) => s.utf8 || "")
        .join("")
        .replace(/\n+/g, " ")
        .trim();
      if (!text) continue;
      const start = ev.tStartMs / 1000;
      const dur = (ev.dDurationMs || 2500) / 1000;
      cues.push({ start, end: start + dur, text });
    }
    return cues;
  } catch (err) {
    console.error("[Subtitle] Lỗi lấy phụ đề YouTube:", err);
    return [];
  }
}

function extractJsonArray(rawText: string): string[] | null {
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const start = cleaned.indexOf("[");
    const end = cleaned.lastIndexOf("]");
    if (start === -1 || end === -1) return null;
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed.map((x) => String(x)) : null;
  } catch {
    return null;
  }
}

async function translateBatchOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  prompt: string,
  extraHeaders?: Record<string, string>
): Promise<string[] | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(extraHeaders || {}),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim() || "";
    return extractJsonArray(content);
  } catch {
    return null;
  }
}

type ProviderOrder = Array<"gemini" | "groq" | "openrouter">;

function resolveTranslationContext(
  targetLang: string,
  config?: AiKeyConfig
) {
  const geminiKey = config?.geminiKey || process.env.GEMINI_API_KEY?.trim() || "";
  const groqKey = config?.groqKey || process.env.GROQ_API_KEY?.trim() || "";
  const openrouterKey =
    config?.openrouterKey || process.env.OPENROUTER_API_KEY?.trim() || "";
  const pref = config?.provider || "auto";
  const langName = LANG_LABELS[targetLang] || targetLang;

  // For text-to-text subtitle translation, Groq (Llama 3.3 70B) is <1s & avoids Gemini 503
  const order: ProviderOrder =
    pref === "gemini"
      ? ["gemini", "groq", "openrouter"]
      : pref === "openrouter"
      ? ["openrouter", "groq", "gemini"]
      : ["groq", "gemini", "openrouter"];

  return { geminiKey, groqKey, openrouterKey, langName, order };
}

async function translateRawBatch(
  batch: RawCue[],
  langName: string,
  order: ProviderOrder,
  keys: { geminiKey: string; groqKey: string; openrouterKey: string }
): Promise<{ cues: SubtitleCue[]; provider: string }> {
  const indexedLines = batch.map((c, idx) => `${idx}: ${c.text}`).join("\n");
  const prompt = `Dịch danh sách các dòng phụ đề video sau sang ${langName} tự nhiên, ngắn gọn dễ đọc. Giữ nguyên số câu và dấu câu (. , ? !) tương ứng với từng câu gốc để ngắt phụ đề khớp hai ngôn ngữ. Trả về ĐÚNG định dạng JSON array các chuỗi theo đúng thứ tự (độ dài array phải đúng bằng ${batch.length}), không thêm giải thích:\n\n${indexedLines}`;

  let parsed: string[] | null = null;
  let usedProvider = "";

  for (const p of order) {
    if (p === "groq" && keys.groqKey) {
      parsed = await translateBatchOpenAiCompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        keys.groqKey,
        "llama-3.3-70b-versatile",
        prompt
      );
      if (parsed) {
        usedProvider = "Groq Llama 3.3 70B";
        break;
      }
    } else if (p === "gemini" && keys.geminiKey) {
      try {
        const { res, modelUsed } = await fetchGeminiWithRetry(keys.geminiKey, {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const rawText =
            data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
          parsed = extractJsonArray(rawText);
          if (parsed) {
            usedProvider = modelUsed;
            break;
          }
        }
      } catch {
        // Try next provider
      }
    } else if (p === "openrouter" && keys.openrouterKey) {
      parsed = await translateBatchOpenAiCompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        keys.openrouterKey,
        "meta-llama/llama-3.3-70b-instruct:free",
        prompt,
        {
          "HTTP-Referer": "https://fakediscord-vn.vercel.app",
          "X-Title": "Tubgether Watch Party",
        }
      );
      if (parsed) {
        usedProvider = "OpenRouter Free";
        break;
      }
    }
  }

  if (parsed) {
    return {
      cues: batch.map((c, idx) => ({
        start: c.start,
        end: c.end,
        original: c.text,
        translated: String(parsed![idx] || c.text),
      })),
      provider: usedProvider,
    };
  }

  return {
    cues: batch.map((c) => ({
      start: c.start,
      end: c.end,
      original: c.text,
      translated: c.text,
    })),
    provider: "",
  };
}

export async function translateCuesWithGemini(
  rawCues: RawCue[],
  targetLang: string,
  config?: AiKeyConfig
): Promise<{ cues: SubtitleCue[]; provider: string }> {
  const limited = rawCues.slice(0, 450);
  const ctx = resolveTranslationContext(targetLang, config);

  if ((!ctx.geminiKey && !ctx.groqKey && !ctx.openrouterKey) || limited.length === 0) {
    return {
      cues: limited.map((c) => ({
        start: c.start,
        end: c.end,
        original: c.text,
        translated: c.text,
      })),
      provider: limited.length === 0 ? "empty" : "Original (No API Key)",
    };
  }

  const BATCH_SIZE = 50;
  const batches: RawCue[][] = [];
  for (let i = 0; i < limited.length; i += BATCH_SIZE) {
    batches.push(limited.slice(i, i + BATCH_SIZE));
  }

  let usedProvider = "";
  const translatedAll: SubtitleCue[] = [];
  const CONCURRENCY = 3;
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const chunk = batches.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map((b) => translateRawBatch(b, ctx.langName, ctx.order, ctx))
    );
    for (const res of results) {
      if (res.provider) usedProvider = res.provider;
      translatedAll.push(...res.cues);
    }
  }

  return {
    cues: splitLongCues(translatedAll),
    provider: usedProvider || "Original Fallback",
  };
}

/**
 * Progressive ("vừa phát vừa dịch") subtitle translation:
 * Translates the first 35 cues immediately (~1-2s), then continues remaining batches in background.
 */
export async function translateCuesProgressive(
  rawCues: RawCue[],
  targetLang: string,
  config?: AiKeyConfig
): Promise<{
  firstCues: SubtitleCue[];
  provider: string;
  hasMore: boolean;
  continueRemaining: (
    onProgress: (cuesSoFar: SubtitleCue[], provider: string, isDone: boolean) => void,
    shouldContinue: () => boolean
  ) => Promise<void>;
}> {
  const limited = rawCues.slice(0, 1200);
  const ctx = resolveTranslationContext(targetLang, config);

  if ((!ctx.geminiKey && !ctx.groqKey && !ctx.openrouterKey) || limited.length === 0) {
    const fallback = limited.map((c) => ({
      start: c.start,
      end: c.end,
      original: c.text,
      translated: c.text,
    }));
    return {
      firstCues: fallback,
      provider: limited.length === 0 ? "empty" : "Original (No API Key)",
      hasMore: false,
      continueRemaining: async () => {},
    };
  }

  const FIRST_BATCH_SIZE = 35;
  const NEXT_BATCH_SIZE = 50;
  const firstBatch = limited.slice(0, FIRST_BATCH_SIZE);
  const firstRes = await translateRawBatch(firstBatch, ctx.langName, ctx.order, ctx);
  let usedProvider = firstRes.provider || "Original Fallback";
  const accumulated = splitLongCues(firstRes.cues);

  const remainingBatches: RawCue[][] = [];
  for (let i = FIRST_BATCH_SIZE; i < limited.length; i += NEXT_BATCH_SIZE) {
    remainingBatches.push(limited.slice(i, i + NEXT_BATCH_SIZE));
  }

  const continueRemaining = async (
    onProgress: (cuesSoFar: SubtitleCue[], provider: string, isDone: boolean) => void,
    shouldContinue: () => boolean
  ) => {
    for (let i = 0; i < remainingBatches.length; i += 2) {
      if (!shouldContinue()) return;
      const pair = remainingBatches.slice(i, i + 2);
      const results = await Promise.all(
        pair.map((b) => translateRawBatch(b, ctx.langName, ctx.order, ctx))
      );
      if (!shouldContinue()) return;

      for (const r of results) {
        if (r.provider) usedProvider = r.provider;
        accumulated.push(...splitLongCues(r.cues));
      }
      const isDone = i + 2 >= remainingBatches.length;
      onProgress([...accumulated], usedProvider, isDone);
    }
  };

  return {
    firstCues: [...accumulated],
    provider: usedProvider,
    hasMore: remainingBatches.length > 0,
    continueRemaining,
  };
}

export async function translateSingleLineWithGemini(
  text: string,
  targetLang: string
): Promise<{ translated: string; provider: string }> {
  const clean = text.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const langName = LANG_LABELS[targetLang] || targetLang;

  if (!geminiKey || !clean) {
    return { translated: clean, provider: "Original" };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`;
    const prompt = `Dịch câu thoại sau sang ${langName} thật tự nhiên như phụ đề phim (chỉ trả về duy nhất câu đã dịch, không giải thích): "${clean}"`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const out = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (out) {
        return { translated: out, provider: "Gemini 3.8 Flash" };
      }
    }
  } catch (err) {
    console.error("[Subtitle] Lỗi dịch câu live:", err);
  }

  return { translated: clean, provider: "Original" };
}

const EN_CONJUNCTIONS = new Set([
  "and",
  "but",
  "or",
  "so",
  "because",
  "when",
  "while",
  "if",
  "which",
  "that",
  "for",
  "then",
]);

const VI_CONJUNCTIONS = new Set([
  "và",
  "nhưng",
  "hoặc",
  "nên",
  "vì",
  "khi",
  "nếu",
  "mà",
  "để",
]);

function splitOriginalByWeights(original: string, weights: number[]): string[] {
  const clean = original.trim();
  if (!clean || weights.length <= 1) return [clean];
  const words = clean.split(/\s+/);
  if (words.length <= weights.length) {
    return weights.map((_, i) => words[i] || "");
  }

  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const totalWords = words.length;
  const result: string[] = [];
  let wordCursor = 0;

  for (let i = 0; i < weights.length; i++) {
    if (i === weights.length - 1) {
      result.push(words.slice(wordCursor).join(" "));
      break;
    }
    const ideal = Math.max(
      1,
      Math.round((weights[i] / totalWeight) * totalWords)
    );
    const remainingSlots = weights.length - 1 - i;
    const maxAllowed = Math.max(1, totalWords - wordCursor - remainingSlots);
    const minK = Math.max(1, ideal - 3);
    const maxK = Math.min(maxAllowed, ideal + 3);

    let bestK = Math.min(ideal, maxAllowed);
    let bestScore = -Infinity;

    for (let k = minK; k <= maxK; k++) {
      const endWord = words[wordCursor + k - 1] || "";
      const nextWord = (words[wordCursor + k] || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");
      let score = -Math.abs(k - ideal) * 0.8;
      if (/[.!?]["')\]]*$/.test(endWord)) score += 10;
      else if (/[,;:—–]$/.test(endWord)) score += 6;
      else if (EN_CONJUNCTIONS.has(nextWord)) score += 3;

      if (score > bestScore) {
        bestScore = score;
        bestK = k;
      }
    }

    result.push(words.slice(wordCursor, wordCursor + bestK).join(" "));
    wordCursor += bestK;
  }

  return result;
}

function splitSentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ỹ0-9"“'(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLongCues(cues: SubtitleCue[], maxChars = 70): SubtitleCue[] {
  // Pass 1: If a cue contains multiple sentences in BOTH original and translated with matching counts,
  // align them 1-to-1 by sentence first so English and Vietnamese match sentence-for-sentence.
  const aligned: SubtitleCue[] = [];
  for (const cue of cues) {
    const transSents = splitSentences(cue.translated);
    const origSents = splitSentences(cue.original);
    const duration = cue.end - cue.start;
    if (
      transSents.length > 1 &&
      transSents.length === origSents.length &&
      duration > 1.5
    ) {
      const totalChars = transSents.reduce((s, x) => s + x.length, 0) || 1;
      let cursor = cue.start;
      transSents.forEach((ts, idx) => {
        const share = (ts.length / totalChars) * duration;
        const nextEnd =
          idx === transSents.length - 1
            ? cue.end
            : Number((cursor + share).toFixed(2));
        aligned.push({
          start: Number(cursor.toFixed(2)),
          end: nextEnd,
          original: origSents[idx],
          translated: ts,
        });
        cursor = nextEnd;
      });
    } else {
      aligned.push(cue);
    }
  }

  // Pass 2: Split any remaining long cue (> maxChars) proportionally in both languages
  const result: SubtitleCue[] = [];
  for (const cue of aligned) {
    const text = cue.translated.trim();
    const duration = cue.end - cue.start;
    if (text.length <= maxChars || duration <= 1.5) {
      result.push(cue);
      continue;
    }

    // Split text into balanced chunks of <= maxChars at punctuation/conjunction boundaries
    const words = text.split(/\s+/);
    const chunks: string[] = [];
    let current = "";

    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      const candidate = current ? `${current} ${w}` : w;
      if (candidate.length > maxChars && current) {
        chunks.push(current);
        current = w;
      } else {
        current = candidate;
        const nextClean = (words[wi + 1] || "").toLowerCase();
        const atSentenceEnd = /[.!?]["')\]]*$/.test(w);
        const atClausePunct = /[,;:—–]$/.test(w);
        const beforeConj = VI_CONJUNCTIONS.has(nextClean);
        if (
          (atSentenceEnd && current.length >= maxChars * 0.35) ||
          (atClausePunct && current.length >= maxChars * 0.45) ||
          (beforeConj && current.length >= maxChars * 0.6)
        ) {
          chunks.push(current);
          current = "";
        }
      }
    }
    if (current) chunks.push(current);

    // Avoid tiny 1-2 word orphan chunk at the end
    if (
      chunks.length >= 2 &&
      chunks[chunks.length - 1].split(/\s+/).length <= 2 &&
      chunks[chunks.length - 2].length + chunks[chunks.length - 1].length + 1 <=
        maxChars + 18
    ) {
      const last = chunks.pop()!;
      chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${last}`;
    }

    if (chunks.length <= 1) {
      result.push(cue);
      continue;
    }

    const totalChars = chunks.reduce((sum, ch) => sum + ch.length, 0) || 1;
    const origChunks = splitOriginalByWeights(
      cue.original,
      chunks.map((ch) => ch.length)
    );
    let cursor = cue.start;

    chunks.forEach((chunk, idx) => {
      const share = (chunk.length / totalChars) * duration;
      const nextEnd =
        idx === chunks.length - 1 ? cue.end : Number((cursor + share).toFixed(2));
      result.push({
        start: Number(cursor.toFixed(2)),
        end: nextEnd,
        original: origChunks[idx] || "",
        translated: chunk,
      });
      cursor = nextEnd;
    });
  }

  return result;
}

function toSeconds(val: string | number): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  return parseTimestampToSec(String(val));
}

function formatMmSs(sec: number): string {
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export async function generateSubtitlesWithGeminiVideo(
  videoUrl: string,
  videoType: "youtube" | "html5" | "bilibili",
  videoIdOrSrc: string,
  targetLang: string,
  customGeminiKey?: string,
  timeRange?: { startSec: number; endSec: number }
): Promise<{ cues: SubtitleCue[]; provider: string; error?: string }> {
  const geminiKey = customGeminiKey || process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) {
    return {
      cues: [],
      provider: "none",
      error:
        "Video này không có phụ đề gốc nên cần Gemini API Key để AI nghe trực tiếp âm thanh.",
    };
  }

  if (videoType === "bilibili") {
    return {
      cues: [],
      provider: "none",
      error:
        "Bilibili không cho phép server đọc trực tiếp luồng video. Bạn hãy dùng mục 2 (Tải .srt/.vtt) hoặc mục 3 (Dịch giọng nói Live) nhé!",
    };
  }

  const langName = LANG_LABELS[targetLang] || targetLang;
  const rangeInstruction = timeRange
    ? ` Focus ONLY on speech between ${formatMmSs(timeRange.startSec)} and ${formatMmSs(timeRange.endSec)} of the video, keeping timestamps accurate to the full video timeline. If there is no speech in that range, return [].`
    : "";
  const prompt = `Listen carefully to the speech in this video and generate short, natural movie-style subtitles (keep each segment 2 to 4 seconds long, max 12 words per line — split long sentences into short consecutive segments).${rangeInstruction} Translate naturally into ${langName}. Return ONLY a JSON array of objects with keys: "start" (string "MM:SS" or seconds), "end" (string "MM:SS" or seconds), "original" (short original phrase), "translated" (short translated phrase in ${langName}).`;

  const parts: Array<Record<string, unknown>> = [];

  if (videoType === "youtube") {
    parts.push({
      fileData: {
        fileUri: `https://www.youtube.com/watch?v=${videoIdOrSrc}`,
      },
    });
  } else {
    // Direct MP4/WebM URL: fetch up to 18MB for inlineData
    try {
      const vidRes = await fetch(videoUrl);
      if (!vidRes.ok) {
        return {
          cues: [],
          provider: "none",
          error: `Không tải được file video (${vidRes.status}).`,
        };
      }
      const buf = Buffer.from(await vidRes.arrayBuffer());
      if (buf.byteLength > 18 * 1024 * 1024) {
        return {
          cues: [],
          provider: "none",
          error:
            "Video MP4 lớn hơn 18MB nên không gửi trực tiếp qua API được. Hãy dùng mục 2 (.srt/.vtt) hoặc mục 3 (Live AI).",
        };
      }
      const mimeType =
        vidRes.headers.get("content-type")?.split(";")[0] || "video/mp4";
      parts.push({
        inlineData: {
          mimeType,
          data: buf.toString("base64"),
        },
      });
    } catch {
      return {
        cues: [],
        provider: "none",
        error: "Không thể truy cập link video MP4 này từ server.",
      };
    }
  }

  parts.push({ text: prompt });

  try {
    const { res, modelUsed } = await fetchGeminiWithRetry(geminiKey, {
      contents: [{ parts }],
      generationConfig: { responseMimeType: "application/json" },
    });

    if (!res || !res.ok) {
      const status = res?.status || 503;
      const errTxt = res ? await res.text() : "No response";
      console.error("[Subtitle] Gemini multimodal error:", status, errTxt);
      return {
        cues: [],
        provider: "none",
        error:
          status === 503
            ? "Tất cả các model Gemini đều đang quá tải (503). Vui lòng thử lại sau ít phút hoặc dùng file .srt/.vtt."
            : `Gemini API từ chối xử lý video (${status}).`,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText =
      data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    const parsed = JSON.parse(rawText) as Array<{
      start: string | number;
      end: string | number;
      original: string;
      translated: string;
    }>;

    if (!Array.isArray(parsed) || parsed.length === 0) {
      return {
        cues: [],
        provider: "none",
        error: "AI không phát hiện lời thoại nào trong video này.",
      };
    }

    const cues: SubtitleCue[] = parsed
      .map((item) => ({
        start: toSeconds(item.start),
        end: toSeconds(item.end),
        original: String(item.original || "").trim(),
        translated: String(item.translated || item.original || "").trim(),
      }))
      .filter((c) => c.translated && c.end > c.start);

    return {
      cues: splitLongCues(cues),
      provider: `${modelUsed} (Audio-to-Subtitle AI)`,
    };
  } catch (err) {
    console.error("[Subtitle] Lỗi parse phụ đề từ Gemini Video:", err);
    return {
      cues: [],
      provider: "none",
      error: "Không thể phân tích phản hồi phụ đề từ Gemini AI.",
    };
  }
}
