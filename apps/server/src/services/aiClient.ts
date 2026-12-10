import type { ChatMessage } from "../roomStore.js";

export type AiProvider = "auto" | "gemini" | "groq" | "openrouter";

export interface AiKeyConfig {
  provider: AiProvider;
  geminiKey: string;
  groqKey: string;
  openrouterKey: string;
}

const GEMINI_TEXT_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
];

async function callGeminiText(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string } | null> {
  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const out = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (out) return { text: out, model };
    } catch {
      // Try next model
    }
  }
  return null;
}

async function callGroqText(
  apiKey: string,
  prompt: string
): Promise<string | null> {
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function callOpenRouterText(
  apiKey: string,
  prompt: string
): Promise<string | null> {
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://fakediscord-vn.vercel.app",
        "X-Title": "CineSync Watch Party",
      },
      body: JSON.stringify({
        model: "meta-llama/llama-3.3-70b-instruct:free",
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

export async function summarizeRoomChat(
  roomName: string,
  messages: ChatMessage[],
  config: AiKeyConfig
): Promise<{ summary: string; provider: string }> {
  const userMessages = messages.filter((m) => m.type === "user");
  if (userMessages.length === 0) {
    return {
      summary: "Chưa có tin nhắn thảo luận nào trong phòng để tóm tắt.",
      provider: "system",
    };
  }

  const transcript = userMessages
    .slice(-50)
    .map((m) => {
      const timeTag =
        typeof m.videoTime === "number"
          ? `[${Math.floor(m.videoTime / 60)}:${(m.videoTime % 60)
              .toString()
              .padStart(2, "0")}] `
          : "";
      return `${timeTag}${m.sender}: ${m.text}`;
    })
    .join("\n");

  const prompt = `Bạn là trợ lý AI của phòng xem video chung "${roomName}". Hãy tóm tắt ngắn gọn bằng tiếng Việt (3-5 gạch đầu dòng) những nội dung chính mà mọi người vừa thảo luận:\n\n${transcript}`;

  const order: Array<"gemini" | "groq" | "openrouter"> =
    config.provider === "groq"
      ? ["groq", "gemini", "openrouter"]
      : config.provider === "openrouter"
      ? ["openrouter", "gemini", "groq"]
      : ["gemini", "groq", "openrouter"];

  for (const p of order) {
    if (p === "gemini" && config.geminiKey) {
      const out = await callGeminiText(config.geminiKey, prompt);
      if (out) return { summary: out.text, provider: out.model };
    }
    if (p === "groq" && config.groqKey) {
      const out = await callGroqText(config.groqKey, prompt);
      if (out) return { summary: out, provider: "Groq Llama 3.3 70B" };
    }
    if (p === "openrouter" && config.openrouterKey) {
      const out = await callOpenRouterText(config.openrouterKey, prompt);
      if (out) return { summary: out, provider: "OpenRouter Free" };
    }
  }

  const total = userMessages.length;
  const participants = Array.from(new Set(userMessages.map((m) => m.sender)));
  const recentHighlights = userMessages
    .slice(-4)
    .map((m) => `• ${m.sender}: "${m.text}"`)
    .join("\n");

  const fallbackSummary = [
    `Tổng quan: ${total} tin nhắn từ ${participants.length} thành viên (${participants
      .slice(0, 5)
      .join(", ")}).`,
    `Thảo luận gần nhất:\n${recentHighlights}`,
    `(Thêm API Key cá nhân trong mục "API Key & Model AI" nếu muốn dùng model khác khi server quá tải)`,
  ].join("\n\n");

  return { summary: fallbackSummary, provider: "Extractive Fallback" };
}
