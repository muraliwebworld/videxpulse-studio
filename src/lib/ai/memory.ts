import { generateChatCompletion, resolveAiConfig } from "@/lib/ai/provider";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";

/**
 * Deterministic 1536-dim fallback vector so pgvector inserts and cosine queries
 * continue working seamlessly even when no cloud embedding endpoint is configured
 * (e.g., offline dev or chat-only providers).
 */
function deterministicFallbackEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % EMBEDDING_DIMENSIONS;
    vec[idx] += 1;
  }

  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < vec.length; i++) {
      vec[i] = vec[i] / norm;
    }
  } else {
    vec[0] = 1;
  }

  return vec;
}

/**
 * Generates a 1536-dim vector embedding for Personal Twin memories.
 * Uses the configured OpenAI-compatible provider's /embeddings endpoint when available,
 * and falls back safely to a deterministic normalized vector if unavailable.
 */
export async function embedText(text: string): Promise<number[]> {
  const clean = text.trim().slice(0, 4000);
  if (!clean) return deterministicFallbackEmbedding("empty");

  const cfg = resolveAiConfig();
  const explicitModel = process.env.AI_EMBEDDING_MODEL;
  const canTryRemote =
    cfg &&
    (cfg.provider === "openai" ||
      cfg.provider === "openrouter" ||
      Boolean(explicitModel));

  if (!canTryRemote) {
    return deterministicFallbackEmbedding(clean);
  }

  const model =
    explicitModel ||
    (cfg.provider === "openrouter"
      ? "openai/text-embedding-3-small"
      : "text-embedding-3-small");

  try {
    const res = await fetch(`${cfg.baseUrl}/embeddings`, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({ model, input: clean }),
    });

    if (!res.ok) {
      return deterministicFallbackEmbedding(clean);
    }

    const json = (await res.json()) as {
      data?: { embedding?: number[] }[];
    };
    const embedding = json.data?.[0]?.embedding;
    if (Array.isArray(embedding) && embedding.length === EMBEDDING_DIMENSIONS) {
      return embedding;
    }
    return deterministicFallbackEmbedding(clean);
  } catch {
    return deterministicFallbackEmbedding(clean);
  }
}

/**
 * Distills a before/after user edit into a concise, reusable Personal Twin rule.
 */
export async function distillEditPreference(params: {
  beforeText: string;
  afterText: string;
}): Promise<string> {
  const before = params.beforeText.trim().slice(0, 2000);
  const after = params.afterText.trim().slice(0, 2000);

  const ai = await generateChatCompletion({
    temperature: 0.2,
    system: `You analyze how a user edited an AI-generated draft.
Write ONE concise, reusable style or content preference rule (max 25 words) so future AI outputs match what the user prefers.
Do not quote long passages or mention "the user edited". Output only the single rule sentence.`,
    user: `BEFORE:\n${before}\n\nAFTER:\n${after}`,
  });

  if (ai.mode === "live" && ai.text.trim().length > 0) {
    return ai.text.trim().replace(/^["'-]\s*/, "").slice(0, 280);
  }

  // Clear deterministic fallback when no LLM provider is configured
  const beforeWords = before.split(/\s+/).filter(Boolean).length;
  const afterWords = after.split(/\s+/).filter(Boolean).length;
  if (afterWords < beforeWords * 0.75) {
    return `Prefer shorter, more concise drafts (trimmed from ${beforeWords} to ${afterWords} words).`;
  }
  if (afterWords > beforeWords * 1.25) {
    return `Include more detail and context (expanded from ${beforeWords} to ${afterWords} words).`;
  }
  return "Match the user's edited phrasing, tone, and formatting style.";
}
