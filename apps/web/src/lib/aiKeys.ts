export type AiProvider = "auto" | "gemini" | "groq" | "openrouter";

export interface UserAiConfig {
  provider: AiProvider;
  geminiKey: string;
  groqKey: string;
  openrouterKey: string;
}

const STORAGE_KEY = "wp_ai_config";

export function loadUserAiConfig(): UserAiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        provider: parsed.provider || "auto",
        geminiKey: parsed.geminiKey || "",
        groqKey: parsed.groqKey || "",
        openrouterKey: parsed.openrouterKey || "",
      };
    }
  } catch {
    // Ignore storage error
  }
  return {
    provider: "auto",
    geminiKey: "",
    groqKey: "",
    openrouterKey: "",
  };
}

export function saveUserAiConfig(cfg: UserAiConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function hasAnyCustomKey(cfg: UserAiConfig): boolean {
  return Boolean(
    cfg.geminiKey.trim() || cfg.groqKey.trim() || cfg.openrouterKey.trim()
  );
}

export function getAiHeaders(): Record<string, string> {
  const cfg = loadUserAiConfig();
  const headers: Record<string, string> = {
    "x-ai-provider": cfg.provider,
  };
  if (cfg.geminiKey.trim()) headers["x-gemini-api-key"] = cfg.geminiKey.trim();
  if (cfg.groqKey.trim()) headers["x-groq-api-key"] = cfg.groqKey.trim();
  if (cfg.openrouterKey.trim()) {
    headers["x-openrouter-api-key"] = cfg.openrouterKey.trim();
  }
  return headers;
}
