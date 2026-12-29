import type { WorkflowNode } from "@/lib/workflow/schema";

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

  const contextBlock =
    personalContext.length > 0
      ? `\n\nPersonal Twin Context:\n${personalContext.map((m) => `- [${m.kind}] ${m.content}`).join("\n")}`
      : "";

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    // Safe dry-run output so Week 2 workflows execute end-to-end before Week 3/4 LLM keys are added
    return {
      mode: "simulated",
      [outputKey]: `[Simulated AI draft for "${node.data.label}"]\nInstructions: ${instructions}\nContext memories loaded: ${personalContext.length}\nUpstream keys: ${Object.keys(upstreamOutputs).join(", ") || "none"}`,
      tokensUsed: 0,
    };
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.4,
      messages: [
        {
          role: "system",
          content: `You are an AI workflow node inside VidexPulse Studio.${contextBlock}`,
        },
        {
          role: "user",
          content: `${instructions}\n\nUpstream data:\n${JSON.stringify(upstreamOutputs, null, 2).slice(0, 6000)}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI request failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { total_tokens?: number };
  };

  return {
    mode: "live",
    [outputKey]: json.choices?.[0]?.message?.content ?? "",
    tokensUsed: json.usage?.total_tokens ?? 0,
  };
}
