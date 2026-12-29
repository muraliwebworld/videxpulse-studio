# Technical Spec 03 — Inngest Durable Graph Runner

> **Product:** VidexPulse Studio (`videxpulse-studio`)
> **Engine:** Inngest (`inngest`)
> **Scope:** MVP Week 2 & Week 4 (topological execution, `step.run()` memoization, `step.waitForEvent()` human approval, and the "Learn from my edits" loop)

---

## 1. Design Goals

1. **Zero wasted LLM tokens on retry:** Every node executes inside its own `step.run(node.id, ...)` so if step 4 hits a rate limit, steps 1–3 return their memoized outputs instantly.
2. **Personal Twin context injected automatically:** Before AI nodes execute, fetch the user's relevant `pgvector` memories (scoped to `userId`).
3. **Human-in-the-loop pause/resume:** `human_approval` nodes pause durably for hours or days via `step.waitForEvent()` without tying up serverless compute.
4. **Closed-loop learning:** If the user edits an AI-generated draft during approval, capture the `before` vs `after` diff, distill a concise preference rule, embed it, and store it in `context_memories`.

---

## 2. Inngest Event Contracts (`src/lib/inngest/events.ts`)

```typescript
export type VidexPulseEvents = {
  "workflow/run.requested": {
    data: {
      runId: string;
      workflowId: string;
      userId: string;
      triggerPayload: Record<string, unknown>;
    };
  };
  "workflow/approval.submitted": {
    data: {
      runId: string;
      nodeId: string;
      userId: string;
      decision: "approved" | "rejected";
      beforeText: string;
      afterText: string;
    };
  };
};
```

---

## 3. Topological Sort with Cycle Guard (`src/lib/workflow/toposort.ts`)

Uses Kahn's algorithm to produce a deterministic execution order and rejects cycles before any step runs.

```typescript
import type { WorkflowGraph, WorkflowNode } from "./schema";

export class CycleDetectedError extends Error {
  constructor() {
    super("Workflow graph contains a cycle and cannot be executed as a DAG.");
    this.name = "CycleDetectedError";
  }
}

export function topologicalSort(graph: WorkflowGraph): WorkflowNode[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of graph.nodes) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, degree] of inDegree) {
    if (degree === 0) queue.push(id);
  }

  const ordered: WorkflowNode[] = [];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const currentNode = nodeMap.get(currentId);
    if (currentNode) ordered.push(currentNode);

    for (const neighborId of adjacency.get(currentId) ?? []) {
      const nextDegree = (inDegree.get(neighborId) ?? 0) - 1;
      inDegree.set(neighborId, nextDegree);
      if (nextDegree === 0) queue.push(neighborId);
    }
  }

  if (ordered.length !== graph.nodes.length) {
    throw new CycleDetectedError();
  }

  return ordered;
}
```

---

## 4. Main Durable Runner (`src/lib/inngest/functions/run-workflow.ts`)

```typescript
import { eq } from "drizzle-orm";
import { inngest } from "@/lib/inngest/client";
import { db } from "@/db";
import {
  workflows,
  workflowRuns,
  workflowStepLogs,
  outputDiffs,
  contextMemories,
} from "@/db/schema";
import { fetchPersonalContext } from "@/db/queries/memory";
import { topologicalSort } from "@/lib/workflow/toposort";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";
import { embedText, distillEditPreference } from "@/lib/ai/memory";
import { executeAiAgentNode } from "@/lib/runner/handlers/ai-agent";
import { executeAppActionNode } from "@/lib/runner/handlers/app-action";
import { executeCustomCodeNode } from "@/lib/runner/handlers/custom-code";

export const runWorkflow = inngest.createFunction(
  {
    id: "videxpulse-run-workflow",
    retries: 3,
  },
  { event: "workflow/run.requested" },
  async ({ event, step }) => {
    const { runId, workflowId, userId, triggerPayload } = event.data;

    // 1. Load workflow & validate graph
    const workflow = await step.run("load-workflow", async () => {
      const [row] = await db
        .select()
        .from(workflows)
        .where(eq(workflows.id, workflowId))
        .limit(1);

      if (!row || row.userId !== userId) {
        throw new Error("Workflow not found or access denied.");
      }

      const graph = WorkflowGraphSchema.parse(row.graphJson);
      await db
        .update(workflowRuns)
        .set({ status: "running" })
        .where(eq(workflowRuns.id, runId));

      return { id: row.id, name: row.name, graph };
    });

    // 2. Fetch Personal Twin Context (pgvector) once per run
    const personalContext = await step.run("fetch-personal-context", async () => {
      const queryText = JSON.stringify(triggerPayload).slice(0, 1500);
      const queryEmbedding = await embedText(queryText);
      return fetchPersonalContext({ userId, queryEmbedding, limit: 8 });
    });

    // 3. Topological sort (DAG guard)
    const orderedNodes = topologicalSort(workflow.graph);

    // 4. Maintain per-node outputs map so downstream nodes can read upstream results
    const nodeOutputs: Record<string, Record<string, unknown>> = {
      trigger: triggerPayload,
    };

    try {
      for (const node of orderedNodes) {
        if (node.type === "trigger") {
          nodeOutputs[node.id] = triggerPayload;
          continue;
        }

        // --- Human Approval Node (Durable Pause + Learn from Edits) ---
        if (node.type === "human_approval") {
          await step.run(`mark-waiting-${node.id}`, async () => {
            await db
              .update(workflowRuns)
              .set({ status: "waiting_approval" })
              .where(eq(workflowRuns.id, runId));
          });

          const approvalEvent = await step.waitForEvent(`wait-approval-${node.id}`, {
            event: "workflow/approval.submitted",
            timeout: "72h",
            match: "data.runId",
            if: `async.data.nodeId == '${node.id}' && async.data.userId == '${userId}'`,
          });

          if (!approvalEvent || approvalEvent.data.decision === "rejected") {
            await step.run(`mark-cancelled-${node.id}`, async () => {
              await db
                .update(workflowRuns)
                .set({ status: "cancelled", completedAt: new Date() })
                .where(eq(workflowRuns.id, runId));
            });
            return { runId, status: "cancelled", stoppedAt: node.id };
          }

          const { beforeText, afterText } = approvalEvent.data;
          nodeOutputs[node.id] = { approved: true, text: afterText };

          // Resume run status & learn from user's edit if text changed
          await step.run(`learn-from-edit-${node.id}`, async () => {
            await db
              .update(workflowRuns)
              .set({ status: "running" })
              .where(eq(workflowRuns.id, runId));

            if (beforeText.trim() !== afterText.trim()) {
              const learnedRule = await distillEditPreference({
                beforeText,
                afterText,
              });
              const embedding = await embedText(learnedRule);

              const [memory] = await db
                .insert(contextMemories)
                .values({
                  userId,
                  kind: "edit_diff",
                  content: learnedRule,
                  sourceWorkflowId: workflowId,
                  embedding,
                })
                .returning({ id: contextMemories.id });

              await db.insert(outputDiffs).values({
                userId,
                workflowId,
                runId,
                nodeId: node.id,
                beforeText,
                afterText,
                learnedRule,
                memoryId: memory.id,
              });
            }
          });

          continue;
        }

        // --- Standard Step Execution (Memoized per node) ---
        const result = await step.run(`node-${node.id}`, async () => {
          const started = Date.now();
          let output: Record<string, unknown> = {};

          try {
            if (node.type === "ai_agent") {
              output = await executeAiAgentNode({
                node,
                upstreamOutputs: nodeOutputs,
                personalContext: node.data.usePersonalVault ? personalContext : [],
              });
            } else if (node.type === "app_action") {
              output = await executeAppActionNode({
                userId,
                node,
                upstreamOutputs: nodeOutputs,
              });
            } else if (node.type === "custom_code") {
              output = await executeCustomCodeNode({
                node,
                upstreamOutputs: nodeOutputs,
              });
            }

            await db
              .insert(workflowStepLogs)
              .values({
                runId,
                userId,
                nodeId: node.id,
                nodeType: node.type,
                status: "succeeded",
                inputJson: { upstreamKeys: Object.keys(nodeOutputs) },
                outputJson: output,
                durationMs: Date.now() - started,
              })
              .onConflictDoNothing();

            return output;
          } catch (err) {
            const message = err instanceof Error ? err.message : "Unknown step error";
            await db
              .insert(workflowStepLogs)
              .values({
                runId,
                userId,
                nodeId: node.id,
                nodeType: node.type,
                status: "failed",
                errorMessage: message,
                durationMs: Date.now() - started,
              })
              .onConflictDoNothing();
            throw err;
          }
        });

        nodeOutputs[node.id] = result;
      }

      // 5. Mark run succeeded
      await step.run("mark-succeeded", async () => {
        await db
          .update(workflowRuns)
          .set({ status: "succeeded", completedAt: new Date() })
          .where(eq(workflowRuns.id, runId));
      });

      return { runId, status: "succeeded", outputs: nodeOutputs };
    } catch (err) {
      await step.run("mark-failed", async () => {
        await db
          .update(workflowRuns)
          .set({
            status: "failed",
            errorMessage: err instanceof Error ? err.message : "Run failed",
            completedAt: new Date(),
          })
          .where(eq(workflowRuns.id, runId));
      });
      throw err;
    }
  },
);
```

---

## 5. Node Handler Contracts

| Node Type | Handler File | Responsibility |
| --- | --- | --- |
| `ai_agent` | `src/lib/runner/handlers/ai-agent.ts` | Calls Mastra / Vercel AI SDK `generateText`, injecting `personalContext` when `usePersonalVault: true` |
| `app_action` | `src/lib/runner/handlers/app-action.ts` | Looks up `appConnections` by `(userId, provider)` and invokes the corresponding Composio action |
| `custom_code` | `src/lib/runner/handlers/custom-code.ts` | Runs `node.data.config.code` inside an **E2B microVM** (Phase 2); returns a clear "Sandbox not enabled yet" error if invoked before E2B is wired |

---

## 6. Reliability & Phase 2 Evolution

- **Per-run step cap:** Reject graphs exceeding e.g. 20 nodes in MVP to bound execution time and LLM costs.
- **No `eval()` fallback:** `custom_code` nodes must execute only inside E2B (or Cloudflare Workers) with hard timeouts.
- **Phase 2 branching:** Extend `edges` with optional `condition` metadata and skip nodes whose incoming conditional branches evaluate to `false`.
- **Phase 3 self-healing:** In the `catch` block of `node-${node.id}`, optionally dispatch a `workflow/step.failed` event to an Auto-Fix Agent that proposes a patched node config for one-click approval.
