export type AiProviderPreset = "openai" | "openrouter" | "ollama" | "custom";

export type ResolvedAiConfig = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  headers: Record<string, string>;
};

const PRESETS: Record<
  Exclude<AiProviderPreset, "custom">,
  { baseUrl: string; defaultModel: string; requiresKey: boolean }
> = {
  openai: {
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    requiresKey: true,
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    requiresKey: true,
  },
  ollama: {
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.2",
    requiresKey: false,
  },
};

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/**
 * Resolves the active OpenAI-compatible AI provider from environment variables.
 *
 * Supported configurations:
 *  - Explicit: AI_PROVIDER ("openai" | "openrouter" | "ollama" | any custom name),
 *              AI_BASE_URL, AI_API_KEY, AI_MODEL
 *  - Auto-detected fallbacks: OPENROUTER_API_KEY, OPENAI_API_KEY, OLLAMA_BASE_URL
 */
export function resolveAiConfig(override?: {
  provider?: string;
  model?: string;
  baseUrl?: string;
}): ResolvedAiConfig | null {
  const rawProvider = (
    override?.provider ||
    process.env.AI_PROVIDER ||
    (process.env.OPENROUTER_API_KEY
      ? "openrouter"
      : process.env.OPENAI_API_KEY
        ? "openai"
        : process.env.OLLAMA_BASE_URL
          ? "ollama"
          : "")
  )
    .trim()
    .toLowerCase();

  if (!rawProvider) return null;

  const preset =
    rawProvider === "openai" ||
    rawProvider === "openrouter" ||
    rawProvider === "ollama"
      ? PRESETS[rawProvider]
      : null;

  const baseUrl = normalizeBaseUrl(
    override?.baseUrl ||
      process.env.AI_BASE_URL ||
      (rawProvider === "ollama" ? process.env.OLLAMA_BASE_URL || "" : "") ||
      preset?.baseUrl ||
      "",
  );

  if (!baseUrl) return null;

  const apiKey =
    process.env.AI_API_KEY ||
    (rawProvider === "openrouter" ? process.env.OPENROUTER_API_KEY || "" : "") ||
    (rawProvider === "openai" ? process.env.OPENAI_API_KEY || "" : "") ||
    (rawProvider === "ollama" ? "ollama" : "");

  if (preset?.requiresKey && !apiKey) return null;
  if (!preset && !apiKey) return null;

  const model =
    override?.model ||
    process.env.AI_MODEL ||
    (rawProvider === "ollama" ? process.env.OLLAMA_MODEL || "" : "") ||
    preset?.defaultModel ||
    "gpt-4o-mini";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };

  if (rawProvider === "openrouter") {
    headers["HTTP-Referer"] =
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    headers["X-Title"] = "VidexPulse Studio";
  }

  return {
    provider: rawProvider,
    baseUrl,
    apiKey,
    model,
    headers,
  };
}

export async function generateChatCompletion(params: {
  system: string;
  user: string;
  temperature?: number;
  config?: ResolvedAiConfig | null;
  provider?: string;
  model?: string;
}): Promise<
  | { mode: "live"; provider: string; model: string; text: string; tokensUsed: number }
  | { mode: "simulated"; provider: string; model: string; text: string; tokensUsed: number }
> {
  const cfg =
    params.config ??
    resolveAiConfig({ provider: params.provider, model: params.model });

  if (!cfg) {
    return {
      mode: "simulated",
      provider: params.provider || "none",
      model: params.model || "simulated",
      text: "",
      tokensUsed: 0,
    };
  }

  const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? 180_000);
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: cfg.headers,
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: cfg.model,
      temperature: params.temperature ?? 0.4,
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `AI provider "${cfg.provider}" (${cfg.model}) failed (${res.status}): ${errText}`,
    );
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { total_tokens?: number };
  };

  return {
    mode: "live",
    provider: cfg.provider,
    model: cfg.model,
    text: json.choices?.[0]?.message?.content ?? "",
    tokensUsed: json.usage?.total_tokens ?? 0,
  };
}
