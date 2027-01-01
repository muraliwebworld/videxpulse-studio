import { and, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { appConnections, contextMemories } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { generateChatCompletion } from "@/lib/ai/provider";
import {
  AiPilotGraphRequestSchema,
  AiPilotGraphResponseSchema,
} from "@/lib/ai-pilot/schema";
import { buildAiPilotSystemPrompt } from "@/lib/ai-pilot/prompts";
import { sanitizeGraph, topologicalSort } from "@/lib/workflow/validate-graph";
import type { WorkflowGraph } from "@/lib/workflow/schema";

export const maxDuration = 120;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("AI response did not contain a valid JSON object.");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function autoLayoutLeftToRight<
  T extends { nodes: { position: { x: number; y: number } }[] },
>(graph: T): T {
  const NODES_PER_ROW = 3;
  const X_START = 40;
  const Y_START = 60;
  const X_GAP = 275;
  const Y_GAP = 160;

  return {
    ...graph,
    nodes: graph.nodes.map((node, idx) => ({
      ...node,
      position: {
        x: X_START + (idx % NODES_PER_ROW) * X_GAP,
        y: Y_START + Math.floor(idx / NODES_PER_ROW) * Y_GAP,
      },
    })),
  };
}

/**
 * Fixes common slips made by small local models (e.g., qwen2.5:3b):
 * - Replaces accidental "firebase" with "postgresql" or "videxpulse" when user didn't ask for Firebase
 * - Moves "ocr_extract_bill" out of trigger into proper "app_action" (provider: "videxpulse")
 * - Normalizes "show confirmation" steps to provider: "videxpulse", action: "show_confirmation"
 */
function normalizeAiGraph(graph: WorkflowGraph, prompt: string): WorkflowGraph {
  const lowerPrompt = prompt.toLowerCase();
  const userAskedFirebase = /firebase|firestore/.test(lowerPrompt);
  const userAskedPostgres = /postgres|postgresql|database|\bdb\b|table/.test(lowerPrompt);
  const userAskedWebhook = /webhook|http request|post http|http post|api request/.test(lowerPrompt);

  const nodes = graph.nodes.map((node) => {
    const label = node.data.label.toLowerCase();
    const provider = (node.data.provider ?? "").toLowerCase();
    const action = (node.data.action ?? "").toLowerCase();

    if (node.type === "trigger" && userAskedWebhook && provider === "manual") {
      return {
        ...node,
        data: {
          ...node.data,
          provider: "webhook",
          action: "on_event",
        },
      };
    }

    if (
      provider === "ocr_extract_bill" ||
      action === "extract_bill_amount" ||
      action === "ocr_extract_bill"
    ) {
      return {
        ...node,
        type: "app_action" as const,
        data: {
          ...node.data,
          provider: "videxpulse",
          action: "ocr_extract_bill",
        },
      };
    }

    if (
      node.type !== "human_approval" &&
      /\b(approve|approval|review)\b/.test(label) &&
      !label.includes("publish")
    ) {
      return {
        ...node,
        type: "human_approval" as const,
        data: {
          ...node.data,
          provider: "videxpulse",
          action: "wait_for_approval",
        },
      };
    }

    if (label.includes("confirm") || action.includes("confirm")) {
      return {
        ...node,
        type: "app_action" as const,
        data: {
          ...node.data,
          provider: "videxpulse",
          action: "show_confirmation",
        },
      };
    }

    if (!userAskedFirebase && provider === "firebase") {
      return {
        ...node,
        data: {
          ...node.data,
          provider: "postgresql",
          action:
            label.includes("create") || label.includes("new table")
              ? "create_table"
              : userAskedPostgres
                ? "save_record"
                : "save_record",
        },
      };
    }

    return node;
  });

  return { nodes, edges: graph.edges };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AiPilotGraphRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Invalid AI-Pilot request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { prompt, mode, currentGraph } = parsed.data;
    let connectedProviders: string[] = [];
    let toneRules: string[] = [];

    const session = await getSession();
    if (session?.user?.id && isDatabaseConfigured()) {
      const db = getDb();
      const [connections, toneRows] = await Promise.all([
        db
          .select({ provider: appConnections.provider })
          .from(appConnections)
          .where(
            and(
              eq(appConnections.userId, session.user.id),
              eq(appConnections.status, "connected"),
            ),
          ),
        db
          .select({ content: contextMemories.content })
          .from(contextMemories)
          .where(
            and(
              eq(contextMemories.userId, session.user.id),
              eq(contextMemories.isActive, true),
              eq(contextMemories.kind, "tone"),
            ),
          )
          .limit(5),
      ]);

      connectedProviders = [...new Set(connections.map((c) => c.provider))];
      toneRules = toneRows.map((r) => r.content);
    }

    const userPrompt =
      mode === "modify" && currentGraph
        ? `Current workflow graph:\n${JSON.stringify(currentGraph, null, 2)}\n\nRequested change:\n${prompt}`
        : prompt;

    const result = await generateChatCompletion({
      system: buildAiPilotSystemPrompt({
        connectedProviders,
        toneRules,
        mode,
      }),
      user: userPrompt,
      temperature: 0.2,
    });

    if (result.mode === "simulated") {
      return Response.json(
        {
          error:
            "No AI provider configured yet. Set AI_PROVIDER / AI_API_KEY / AI_BASE_URL / AI_MODEL (OpenAI, OpenRouter, Ollama, or custom) in Coolify to generate live graphs.",
        },
        { status: 503 },
      );
    }

    const rawJson = extractJsonObject(result.text);
    const validated = AiPilotGraphResponseSchema.parse(rawJson);
    const normalized = normalizeAiGraph(validated.graph, prompt);
    const cleanGraph = autoLayoutLeftToRight(sanitizeGraph(normalized));
    topologicalSort(cleanGraph);

    return Response.json({
      ...validated,
      graph: cleanGraph,
      provider: result.provider,
      model: result.model,
    });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI-Pilot could not generate a valid workflow graph.",
      },
      { status: 500 },
    );
  }
}
