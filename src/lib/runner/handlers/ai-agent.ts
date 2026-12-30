import type { WorkflowNode } from "@/lib/workflow/schema";
import { generateChatCompletion } from "@/lib/ai/provider";

export type PersonalContextMemory = {
  id: string;
  kind: string;
  content: string;
  sourceProvider: string | null;
  similarity: number;
};

export async function executeAiAgentNode(params: {
  node: WorkflowNode;
  upstreamOutputs: Record<string, Record<string, unknown>>;
  personalContext: PersonalContextMemory[];
}): Promise<Record<string, unknown>> {
  const { node, upstreamOutputs, personalContext } = params;
  const instructions =
    typeof node.data.config.instructions === "string" &&
    node.data.config.instructions.trim().length > 0
      ? node.data.config.instructions.trim()
      : `Execute step "${node.data.label}".`;
  const outputKey =
    typeof node.data.config.outputKey === "string" &&
    node.data.config.outputKey.trim().length > 0
      ? node.data.config.outputKey.trim()
      : "draft";
  const model =
    typeof node.data.config.model === "string" &&
    node.data.config.model.trim().length > 0
      ? node.data.config.model.trim()
      : undefined;

  const contextBlock =
    personalContext.length > 0
      ? `\n\nPersonal Twin Context:\n${personalContext.map((m) => `- [${m.kind}] ${m.content}`).join("\n")}`
      : "";

  const result = await generateChatCompletion({
    provider: node.data.provider,
    model,
    system: `You are an AI workflow node inside VidexPulse Studio.${contextBlock}`,
    user: `${instructions}\n\nUpstream data:\n${JSON.stringify(upstreamOutputs, null, 2).slice(0, 6000)}`,
    temperature: 0.4,
  });

  if (result.mode === "simulated") {
    return {
      mode: "simulated",
      provider: result.provider,
      model: result.model,
      [outputKey]: `[Simulated AI draft for "${node.data.label}"]\nInstructions: ${instructions}\nContext memories loaded: ${personalContext.length}\nUpstream keys: ${Object.keys(upstreamOutputs).join(", ") || "none"}\n\nTip: Configure AI_PROVIDER / AI_BASE_URL / AI_API_KEY / AI_MODEL (OpenAI, OpenRouter, Ollama, or custom) to run live.`,
      tokensUsed: 0,
    };
  }

  return {
    mode: "live",
    provider: result.provider,
    model: result.model,
    [outputKey]: result.text,
    tokensUsed: result.tokensUsed,
  };
}
