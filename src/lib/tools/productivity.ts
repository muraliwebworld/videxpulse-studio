import { resolveAiConfig, generateChatCompletion } from "@/lib/ai/provider";
import { parseReceiptText, type ParsedBill } from "./receipt-parser";

function tryParseJson(raw: string): Record<string, unknown> | null {
  try {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fenced ? fenced[1].trim() : raw.trim();
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start === -1 || end === -1) return null;
    return JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * 1. Bill / Receipt Extraction (Tiered: Android-ported Regex + optional AI cross-check).
 *    Always prefers regex amount when valid so the LLM doesn't hallucinate a leading '7' on ₹.
 */
export async function extractBillStructured(rawText: string): Promise<ParsedBill & { engine: "regex" | "regex+ai" }> {
  const baseline = parseReceiptText(rawText);
  const cfg = resolveAiConfig();
  if (!cfg) {
    return { ...baseline, engine: "regex" };
  }

  try {
    const ai = await generateChatCompletion({
      temperature: 0.1,
      system: `You are a multi-currency financial receipt parser.
Rules:
1. Extract actual payment cost as numeric float in "amount".
2. NEVER use bank account last-4 digits or UPI transaction IDs as amount.
3. INDIAN RUPEE OCR ARTIFACT: OCR often reads '₹' as leading '7' (e.g., "7500" -> 500, "71,499" -> 1499).
4. Return ONLY valid JSON: {"merchantName": string, "amount": number, "currency": "INR|USD|EUR|...", "billingCycle": "Monthly|Yearly|Quarterly|Weekly", "category": string}`,
      user: rawText.slice(0, 4000),
    });

    const parsed = tryParseJson(ai.text);
    if (!parsed) return { ...baseline, engine: "regex" };

    const aiAmount = typeof parsed.amount === "number" ? parsed.amount : Number(parsed.amount);
    const aiMerchant = typeof parsed.merchantName === "string" ? parsed.merchantName.trim() : "";
    const aiCurrency = typeof parsed.currency === "string" ? parsed.currency.trim().toUpperCase() : "";
    const aiCategory = typeof parsed.category === "string" ? parsed.category.trim() : "";

    return {
      ...baseline,
      merchantName: baseline.merchantName !== "General Expense" ? baseline.merchantName : aiMerchant || baseline.merchantName,
      amount: baseline.amount > 0 ? baseline.amount : Number.isFinite(aiAmount) && aiAmount > 0 ? aiAmount : 0,
      currency: aiCurrency.length === 3 ? aiCurrency : baseline.currency,
      category: baseline.category !== "General" ? baseline.category : aiCategory || baseline.category,
      confidence: Math.min(1, Number((baseline.confidence + 0.1).toFixed(2))),
      engine: "regex+ai",
    };
  } catch {
    return { ...baseline, engine: "regex" };
  }
}

/**
 * 2. Vision / Image Object Identification & Field Extraction.
 *    Works with OpenAI (gpt-4o-mini), OpenRouter (google/gemini-2.0-flash-001), or Ollama (llama3.2-vision / qwen2.5-vl).
 */
export async function analyzeImageWithPrompt(params: {
  imageDataUrl: string;
  prompt: string;
}): Promise<{
  mode: "live" | "unconfigured" | "error";
  result: string;
  objects?: string[];
  provider?: string;
  model?: string;
}> {
  const visionModel = process.env.AI_VISION_MODEL?.trim() || undefined;
  const cfg = resolveAiConfig(visionModel ? { model: visionModel } : undefined);
  if (!cfg) {
    return {
      mode: "unconfigured",
      result:
        "Configure a vision-capable AI provider (e.g., AI_VISION_MODEL=llama3.2-vision or qwen2.5vl on Ollama, OpenRouter google/gemini-2.0-flash-001, or OpenAI gpt-4o-mini) to analyze images.",
    };
  }

  const timeoutMs = Number(process.env.AI_VISION_TIMEOUT_MS ?? 120_000);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: cfg.headers,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `${params.prompt}\nReturn JSON with {"summary": string, "objects": string[], "extracted": object} when possible.`,
              },
              {
                type: "image_url",
                image_url: { url: params.imageDataUrl },
              },
            ],
          },
        ],
      }),
    });
  } catch (err) {
    return {
      mode: "error",
      provider: cfg.provider,
      model: cfg.model,
      result: `Could not reach vision provider "${cfg.provider}" (${cfg.model}): ${err instanceof Error ? err.message : "network error"}`,
    };
  }

  if (!res.ok) {
    const errText = await res.text();
    const isTextOnlyModel =
      /vision|image|multimodal|does not support/i.test(errText) ||
      /^qwen2\.5:|llama3\.2$/i.test(cfg.model);
    return {
      mode: "error",
      provider: cfg.provider,
      model: cfg.model,
      result: isTextOnlyModel
        ? `Model "${cfg.model}" on ${cfg.provider} appears to be text-only and does not support image input. Pull a vision model (e.g. "ollama pull llama3.2-vision" or "ollama pull qwen2.5vl") and set AI_VISION_MODEL in Coolify.`
        : `Vision request failed (${res.status}) on ${cfg.provider} (${cfg.model}): ${errText}`,
    };
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = json.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) {
    return {
      mode: "error",
      provider: cfg.provider,
      model: cfg.model,
      result: `Model "${cfg.model}" returned an empty response. Make sure you are using a vision-capable model (e.g., AI_VISION_MODEL=llama3.2-vision or qwen2.5vl on Ollama).`,
    };
  }

  const parsed = tryParseJson(text);

  return {
    mode: "live",
    result: text,
    objects: Array.isArray(parsed?.objects)
      ? parsed.objects.filter((x): x is string => typeof x === "string")
      : undefined,
    provider: cfg.provider,
    model: cfg.model,
  };
}

/**
 * 3. Spam User & Content Detector.
 */
export async function detectSpamContent(input: {
  text: string;
  author?: string;
}): Promise<{
  isSpam: boolean;
  score: number;
  reason: string;
  action: "allow" | "flag" | "block";
  engine: "heuristic" | "ai";
}> {
  const combined = `${input.author ?? ""} ${input.text}`.toLowerCase();
  const redFlags: string[] = [];
  if (/crypto giveaway|guaranteed return|double your money|free gift card|click here now|urgent wire/i.test(combined)) {
    redFlags.push("Suspicious promotional/scam phrase");
  }
  if ((combined.match(/https?:\/\//g) ?? []).length >= 3) {
    redFlags.push("Excessive external links");
  }
  if (/(.)\1{6,}/.test(combined)) {
    redFlags.push("Repeated character spam pattern");
  }

  const cfg = resolveAiConfig();
  if (!cfg) {
    const score = Math.min(1, redFlags.length * 0.45);
    return {
      isSpam: score >= 0.45,
      score,
      reason: redFlags.length > 0 ? redFlags.join("; ") : "No obvious spam patterns detected (heuristic check).",
      action: score >= 0.8 ? "block" : score >= 0.45 ? "flag" : "allow",
      engine: "heuristic",
    };
  }

  const ai = await generateChatCompletion({
    temperature: 0.1,
    system: `You are a spam & abuse moderation classifier. Return ONLY JSON:
{"isSpam": boolean, "score": number (0 to 1), "reason": string, "action": "allow"|"flag"|"block"}`,
    user: `Author: ${input.author ?? "unknown"}\nContent:\n${input.text.slice(0, 4000)}`,
  });

  const parsed = tryParseJson(ai.text);
  const score = typeof parsed?.score === "number" ? Math.max(0, Math.min(1, parsed.score)) : 0;
  const action =
    parsed?.action === "block" || parsed?.action === "flag" || parsed?.action === "allow"
      ? parsed.action
      : score >= 0.8
        ? "block"
        : score >= 0.45
          ? "flag"
          : "allow";

  return {
    isSpam: Boolean(parsed?.isSpam ?? score >= 0.45),
    score,
    reason: typeof parsed?.reason === "string" ? parsed.reason : "Classified by AI.",
    action,
    engine: "ai",
  };
}

/**
 * 4. Grammar Fix & Sentence / Description Reformatter.
 */
export async function rewriteAndFixText(input: {
  text: string;
  goal: string;
  toneRules?: string[];
}): Promise<{ corrected: string; notes: string; mode: "live" | "unconfigured" }> {
  const cfg = resolveAiConfig();
  if (!cfg) {
    return {
      mode: "unconfigured",
      corrected: input.text,
      notes: "Configure AI_PROVIDER / AI_API_KEY / AI_BASE_URL to enable live grammar fixing and rewriting.",
    };
  }

  const toneBlock =
    input.toneRules && input.toneRules.length > 0
      ? `\nPersonal Twin tone rules:\n${input.toneRules.map((r) => `- ${r}`).join("\n")}`
      : "";

  const ai = await generateChatCompletion({
    temperature: 0.3,
    system: `You fix grammar mistakes and reformat text cleanly. Return ONLY JSON: {"corrected": string, "notes": string}.${toneBlock}`,
    user: `Goal: ${input.goal}\n\nText:\n${input.text.slice(0, 6000)}`,
  });

  const parsed = tryParseJson(ai.text);
  return {
    mode: "live",
    corrected: typeof parsed?.corrected === "string" ? parsed.corrected : ai.text,
    notes: typeof parsed?.notes === "string" ? parsed.notes : "Updated successfully.",
  };
}

/**
 * 5. Safe CSV formatter for extracted bills/records.
 */
function csvCell(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatRecordsCsv(
  rows: {
    receiptDate: string | null;
    merchantName: string;
    amount: string;
    currency: string;
    category: string;
    billingCycle: string;
    isRecurring: boolean;
    nextRenewalDate: string | null;
    confidence: string;
    sourceType: string;
  }[],
): string {
  const header = [
    "receipt_date",
    "merchant_name",
    "amount",
    "currency",
    "category",
    "billing_cycle",
    "is_recurring",
    "next_renewal_date",
    "confidence",
    "source_type",
  ].join(",");

  const body = rows.map((r) =>
    [
      csvCell(r.receiptDate),
      csvCell(r.merchantName),
      csvCell(r.amount),
      csvCell(r.currency),
      csvCell(r.category),
      csvCell(r.billingCycle),
      csvCell(r.isRecurring),
      csvCell(r.nextRenewalDate),
      csvCell(r.confidence),
      csvCell(r.sourceType),
    ].join(","),
  );

  return [header, ...body].join("\n");
}
