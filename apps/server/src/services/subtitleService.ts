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

export async function fetchYouTubeCaptions(videoId: string): Promise<RawCue[]> {
  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9,vi;q=0.8",
      },
    });
    if (!pageRes.ok) return [];
    const html = await pageRes.text();

    const marker = '"captionTracks":';
    const idx = html.indexOf(marker);
    if (idx === -1) return [];

    // Extract JSON array of captionTracks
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
    if (endIdx === -1) return [];

    const tracks = JSON.parse(after.slice(0, endIdx)) as Array<{
      baseUrl: string;
      languageCode: string;
      kind?: string;
    }>;
    if (!tracks || tracks.length === 0) return [];

    // Prefer manual captions, then English/Vietnamese/first available
    const preferred =
      tracks.find((t) => t.kind !== "asr" && t.languageCode === "en") ||
      tracks.find((t) => t.kind !== "asr") ||
      tracks.find((t) => t.languageCode === "en") ||
      tracks[0];

    const jsonUrl = `${preferred.baseUrl}&fmt=json3`;
    const capRes = await fetch(jsonUrl);
    if (!capRes.ok) return [];

    const capJson = (await capRes.json()) as {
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

export async function translateCuesWithGemini(
  rawCues: RawCue[],
  targetLang: string
): Promise<{ cues: SubtitleCue[]; provider: string }> {
  const limited = rawCues.slice(0, 180);
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const langName = LANG_LABELS[targetLang] || targetLang;

  if (!geminiKey || limited.length === 0) {
    return {
      cues: limited.map((c) => ({
        start: c.start,
        end: c.end,
        original: c.text,
        translated: c.text,
      })),
      provider: geminiKey ? "empty" : "Original (No GEMINI_API_KEY)",
    };
  }

  const BATCH_SIZE = 45;
  const translatedAll: SubtitleCue[] = [];
  let usedGemini = false;

  for (let i = 0; i < limited.length; i += BATCH_SIZE) {
    const batch = limited.slice(i, i + BATCH_SIZE);
    const indexedLines = batch.map((c, idx) => `${idx}: ${c.text}`).join("\n");

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`;
      const prompt = `Dịch danh sách các dòng phụ đề video sau sang ${langName} tự nhiên, ngắn gọn dễ đọc. Trả về ĐÚNG định dạng JSON array các chuỗi theo đúng thứ tự (độ dài array phải đúng bằng ${batch.length}), không thêm giải thích hay markdown:\n\n${indexedLines}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawText =
          data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        const parsed = JSON.parse(rawText) as string[];
        if (Array.isArray(parsed)) {
          usedGemini = true;
          batch.forEach((c, idx) => {
            translatedAll.push({
              start: c.start,
              end: c.end,
              original: c.text,
              translated: String(parsed[idx] || c.text),
            });
          });
          continue;
        }
      }
    } catch (err) {
      console.error("[Subtitle] Lỗi dịch batch Gemini:", err);
    }

    // Fallback for this batch
    batch.forEach((c) => {
      translatedAll.push({
        start: c.start,
        end: c.end,
        original: c.text,
        translated: c.text,
      });
    });
  }

  return {
    cues: translatedAll,
    provider: usedGemini ? "Gemini 3.8 Flash" : "Original Fallback",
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
