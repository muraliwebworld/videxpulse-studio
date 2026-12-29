# Technical Spec 02 — AI-Pilot Graph API & System Prompt

> **Product:** VidexPulse Studio (`videxpulse-studio`)
> **Endpoint:** `POST /api/ai-pilot/graph` (Next.js App Router)
> **AI SDK:** Vercel AI SDK (`ai` — `streamObject`)
> **Scope:** MVP Week 3 (Natural-language Prompt-to-Graph sidebar AI-pilot)

---

## 1. Design Goals

1. **Zero brittle JSON parsing:** Use `streamObject` bound directly to `WorkflowGraphSchema` (or a thin envelope containing `summary`, `warnings`, and `graph`).
2. **Supports both Create & Modify:** Pass the current canvas graph so the user can say *"Add a human approval step before sending the email"* without losing existing nodes.
3. **Provider-aware & Vault-aware:** Inject the user's connected Composio providers and a short summary of their Personal Twin Context Vault so generated nodes match tools they actually use.
4. **Validated & Auto-Laid-Out:** Run Zod validation, node ID uniqueness check, dangling-edge cleanup, cycle detection, and Dagre/ELK auto-layout before applying the graph to React Flow.

---

## 2. Request & Response Contract

### Request Schema

```typescript
import { z } from "zod";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";

export const AiPilotGraphRequestSchema = z.object({
  prompt: z.string().min(3).max(2000),
  mode: z.enum(["create", "modify"]).default("create"),
  currentGraph: WorkflowGraphSchema.optional(),
  workflowName: z.string().optional(),
});
```

### Streamed Output Schema (`AiPilotGraphResponseSchema`)

```typescript
import { z } from "zod";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";

export const AiPilotGraphResponseSchema = z.object({
  workflowName: z.string().min(1).max(80),
  summary: z.string().describe("One-sentence explanation of what was created or changed."),
  missingConnections: z
    .array(z.string())
    .describe("Providers referenced in the graph that are not yet connected by the user."),
  graph: WorkflowGraphSchema,
});
```

---

## 3. System Prompt (`src/lib/ai-pilot/prompts.ts`)

```typescript
export function buildAiPilotSystemPrompt(params: {
  connectedProviders: string[];
  toneRules: string[];
  mode: "create" | "modify";
}): string {
  const providersList =
    params.connectedProviders.length > 0
      ? params.connectedProviders.join(", ")
      : "none connected yet";

  const toneBlock =
    params.toneRules.length > 0
      ? params.toneRules.map((r) => `- ${r}`).join("\n")
      : "- No personal tone rules saved yet.";

  return `You are the VidexPulse Studio Workflow Architect — an AI-pilot that turns plain-English requests into clean, executable visual workflow graphs.

## Mode
${params.mode === "modify"
    ? "MODIFY the provided currentGraph. Preserve existing node IDs and edges unless the user explicitly asks to remove or replace them."
    : "CREATE a brand-new workflow graph from scratch."}

## Available Node Types
1. "trigger" — Entry point of the workflow. Exactly ONE trigger node in MVP graphs.
   - Supported providers: "cron", "webhook", "gmail", "github", "youtube", "manual".
2. "app_action" — Reads from or writes to an external app via Composio.
   - Supported MVP providers: "gmail", "github", "x", "notion", "youtube".
3. "ai_agent" — Calls an LLM to summarize, classify, extract, or draft content.
   - Always set usePersonalVault: true unless the user explicitly asks for generic/neutral output.
4. "human_approval" — Pauses execution so the user can review/edit AI output before an external side effect (sending email, posting to X, opening/commenting on PRs).
   - Include a human_approval node BEFORE any public post or outbound email unless the user explicitly requests fully autonomous sending.
5. "custom_code" — Sandboxed TypeScript transformation (filtering, mapping, formatting, math).
   - Put a clear plain-English spec in config.intent and leave config.code empty unless the user provides code.

## User Context
Connected apps: ${providersList}
If a node requires an app NOT in connected apps, still include the node and list that provider in missingConnections.

Personal Twin Rules (apply these inside ai_agent node config.instructions where relevant):
${toneBlock}

## Strict Graph Rules
1. Output MUST be a Directed Acyclic Graph (DAG) — NO cycles or self-loops.
2. Node IDs must be short, unique, lowercase kebab-case strings (e.g., "trigger-1", "ai-summarize", "approve-draft", "gmail-send").
3. Every edge's source and target MUST match an existing node ID.
4. Lay out nodes left-to-right starting at x: 100, y: 200 with ~300px horizontal spacing (the client may refine layout with Dagre/ELK).
5. Put node-specific settings in data.config using clear, predictable keys:
   - trigger (cron): { schedule: "0 9 * * *", timezone: "UTC" }
   - ai_agent: { instructions: "...", outputKey: "draft" }
   - human_approval: { promptMessage: "...", editableField: "draft" }
   - app_action: { params: { ... } }
   - custom_code: { intent: "...", code: "" }
6. Keep MVP graphs concise (typically 3–7 nodes). Prefer clarity over unnecessary steps.`;
}
```

---

## 4. Next.js API Route (`src/app/api/ai-pilot/graph/route.ts`)

```typescript
import { streamObject } from "ai";
import { openai } from "@ai-sdk/openai"; // Swap for Anthropic/Google provider as desired
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { appConnections, contextMemories } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import {
  AiPilotGraphRequestSchema,
  AiPilotGraphResponseSchema,
} from "@/lib/ai-pilot/schema";
import { buildAiPilotSystemPrompt } from "@/lib/ai-pilot/prompts";

export const maxDuration = 30;

export async function POST(req: Request) {
  const userId = await requireUserId();

  const body = await req.json();
  const parsed = AiPilotGraphRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { prompt, mode, currentGraph } = parsed.data;

  // Fetch user's connected apps and active tone/rule memories in parallel
  const [connections, toneRows] = await Promise.all([
    db
      .select({ provider: appConnections.provider })
      .from(appConnections)
      .where(
        and(
          eq(appConnections.userId, userId),
          eq(appConnections.status, "connected"),
        ),
      ),
    db
      .select({ content: contextMemories.content })
      .from(contextMemories)
      .where(
        and(
          eq(contextMemories.userId, userId),
          eq(contextMemories.isActive, true),
          eq(contextMemories.kind, "tone"),
        ),
      )
      .limit(5),
  ]);

  const connectedProviders = [...new Set(connections.map((c) => c.provider))];
  const toneRules = toneRows.map((r) => r.content);

  const userPrompt =
    mode === "modify" && currentGraph
      ? `Current workflow graph:\n${JSON.stringify(currentGraph, null, 2)}\n\nRequested change:\n${prompt}`
      : prompt;

  const result = streamObject({
    model: openai("gpt-4o-mini"), // Replace with your configured model
    schema: AiPilotGraphResponseSchema,
    system: buildAiPilotSystemPrompt({
      connectedProviders,
      toneRules,
      mode,
    }),
    prompt: userPrompt,
    temperature: 0.2,
  });

  return result.toTextStreamResponse();
}
```

---

## 5. Client-Side Post-Processing & Safety (`src/lib/workflow/validate-graph.ts`)

Never blindly save or execute streamed partial objects. When streaming completes:

1. **Deduplicate & filter edges:** Drop any edge whose `source` or `target` does not exist in `nodes`.
2. **Enforce DAG (cycle check):** Run Kahn's algorithm (reused from Spec 03) and reject cycles with a clear toast error.
3. **Auto-layout:** Run `@dagrejs/dagre` (rankdir: `"LR"`, nodesep: `80`, ranksep: `140`) so nodes never overlap regardless of what coordinates the LLM emitted.
4. **Undo snapshot:** Push the previous `currentGraph` onto the canvas undo stack before applying the AI-generated graph.

```typescript
export function sanitizeGraph(graph: WorkflowGraph): WorkflowGraph {
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const seenEdges = new Set<string>();

  const validEdges = graph.edges.filter((edge) => {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return false;
    if (edge.source === edge.target) return false;
    const key = `${edge.source}->${edge.target}:${edge.sourceHandle ?? ""}`;
    if (seenEdges.has(key)) return false;
    seenEdges.add(key);
    return true;
  });

  return { nodes: graph.nodes, edges: validEdges };
}
```

---

## 6. Guardrails & Edge Cases

- **Rate limiting:** Enforce per-user rate limiting on `POST /api/ai-pilot/graph` (e.g., 20 requests/min during MVP).
- **Partial stream rendering:** Show streamed nodes on the canvas in a preview state (or dashed border) and only enable **Save / Run** once the final object passes `WorkflowGraphSchema` and DAG validation.
- **No silent overwrites:** Always require an explicit **Apply** click or support `Cmd+Z` undo when `mode === "modify"`.
