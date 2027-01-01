import { z } from "zod";
import { getSession } from "@/lib/auth";
import { generateChatCompletion } from "@/lib/ai/provider";

const RequestSchema = z.object({
  intent: z.string().min(5).max(1500),
});

function stripCodeFences(raw: string): string {
  const match = raw.match(/```(?:ts|typescript|js|javascript)?\s*([\s\S]*?)```/i);
  return (match ? match[1] : raw).trim();
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Describe what the TypeScript function should do (at least 5 characters)." },
        { status: 400 },
      );
    }

    const ai = await generateChatCompletion({
      temperature: 0.15,
      system: `You write clean, safe, dependency-free TypeScript transform functions for VidexPulse Studio custom_code nodes.
Output ONLY the TypeScript code (no explanation, no markdown fences).
The function signature MUST be:
export function transform(input: Record<string, unknown>): Record<string, unknown> {
  // ...
}`,
      user: `Task: ${parsed.data.intent}`,
    });

    if (ai.mode === "simulated") {
      const fallbackCode = `export function transform(input: Record<string, unknown>): Record<string, unknown> {
  // Configure AI_PROVIDER / AI_MODEL to generate custom logic automatically.
  // Requested task: ${parsed.data.intent.replace(/\n/g, " ")}
  return {
    ...input,
    transformed: true,
    note: "Generated placeholder — configure an AI provider to synthesize full logic.",
  };
}`;
      return Response.json({ mode: "simulated", code: fallbackCode });
    }

    return Response.json({
      mode: "live",
      provider: ai.provider,
      model: ai.model,
      code: stripCodeFences(ai.text),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to generate code." },
      { status: 500 },
    );
  }
}
