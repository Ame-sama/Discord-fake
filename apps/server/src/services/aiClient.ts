import type { ChatMessage } from "../roomStore.js";

export async function summarizeRoomChat(
  roomName: string,
  messages: ChatMessage[]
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

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`;
      const prompt = `Bạn là trợ lý AI của phòng xem video chung "${roomName}". Hãy tóm tắt ngắn gọn bằng tiếng Việt (3-5 gạch đầu dòng) những nội dung chính mà mọi người vừa thảo luận:\n\n${transcript}`;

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
        const text =
          data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        if (text) {
          return { summary: text, provider: "Gemini 3.8 Flash" };
        }
      } else {
        const errText = await res.text();
        console.error(`[AI] Gemini API lỗi (${res.status}):`, errText);
      }
    } catch (err) {
      console.error("[AI] Lỗi gọi Gemini API, chuyển sang fallback:", err);
    }
  }

  // Extractive fallback when GEMINI_API_KEY is not configured
  const total = userMessages.length;
  const participants = Array.from(new Set(userMessages.map((m) => m.sender)));

  const recentHighlights = userMessages
    .slice(-4)
    .map((m) => `• ${m.sender}: "${m.text}"`)
    .join("\n");

  const fallbackSummary = [
    `📊 Tổng quan: ${total} tin nhắn từ ${participants.length} thành viên (${participants.slice(0, 5).join(", ")}).`,
    `💬 Thảo luận gần nhất:\n${recentHighlights}`,
    `(Lưu ý: Thêm GEMINI_API_KEY vào apps/server/.env để kích hoạt tóm tắt ngữ nghĩa bằng Gemini LLM)`,
  ].join("\n\n");

  return { summary: fallbackSummary, provider: "Extractive Fallback" };
}
