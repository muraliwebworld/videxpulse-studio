import { and, eq } from "drizzle-orm";
import { inngest } from "@/lib/inngest/client";
import { getDb } from "@/db";
import {
  workflows,
  workflowRuns,
  workflowStepLogs,
  outputDiffs,
  contextMemories,
} from "@/db/schema";
import { fetchPersonalContext } from "@/db/queries/memory";
import { embedText, distillEditPreference } from "@/lib/ai/memory";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";
import { topologicalSort } from "@/lib/workflow/validate-graph";
import { evaluateEdgeCondition } from "@/lib/workflow/conditions";
import { executeAiAgentNode } from "@/lib/runner/handlers/ai-agent";
import { executeAppActionNode } from "@/lib/runner/handlers/app-action";
import { executeCustomCodeNode } from "@/lib/runner/handlers/custom-code";

function extractDraftText(
  nodeOutputs: Record<string, Record<string, unknown>>,
): string {
  const entries = Object.values(nodeOutputs);
  for (let i = entries.length - 1; i >= 0; i--) {
    const out = entries[i];
    if (typeof out.draft === "string") return out.draft;
    if (typeof out.text === "string") return out.text;
  }
  return "";
}

export const runWorkflow = inngest.createFunction(
  {
    id: "videxpulse-run-workflow",
    retries: 3,
    triggers: [{ event: "workflow/run.requested" }],
  },
  async ({ event, step }) => {
    const { runId, workflowId, userId, triggerPayload } = event.data;
    const db = getDb();

    // 1. Load workflow & mark run as running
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

    // 2. Fetch Personal Twin Context (pgvector + always include active tone rules)
    const personalContext = await step.run("fetch-personal-context", async () => {
      const queryText = JSON.stringify(triggerPayload).slice(0, 1500);
      const queryEmbedding = await embedText(queryText);

      const [semantic, toneRows] = await Promise.all([
        fetchPersonalContext({ userId, queryEmbedding, limit: 6 }),
        db
          .select({
            id: contextMemories.id,
            kind: contextMemories.kind,
            content: contextMemories.content,
            sourceProvider: contextMemories.sourceProvider,
          })
          .from(contextMemories)
          .where(
            and(
              eq(contextMemories.userId, userId),
              eq(contextMemories.isActive, true),
              eq(contextMemories.kind, "tone"),
            ),
          )
          .limit(3),
      ]);

      const merged = new Map<
        string,
        {
          id: string;
          kind: string;
          content: string;
          sourceProvider: string | null;
          similarity: number;
        }
      >();
      for (const t of toneRows) {
        merged.set(t.id, { ...t, similarity: 1 });
      }
      for (const s of semantic) {
        if (!merged.has(s.id)) merged.set(s.id, s);
      }
      return Array.from(merged.values());
    });

    // 3. Topological sort (DAG guard)
    const orderedNodes = topologicalSort(workflow.graph);

    // 4. Track per-node outputs & skipped nodes for conditional branching / fan-out
    const nodeOutputs: Record<string, Record<string, unknown>> = {
      trigger: triggerPayload,
    };
    const skippedNodes = new Set<string>();
    const incomingByTarget = new Map<string, typeof workflow.graph.edges>();
    for (const edge of workflow.graph.edges) {
      const list = incomingByTarget.get(edge.target) ?? [];
      list.push(edge);
      incomingByTarget.set(edge.target, list);
    }
    let totalTokens = 0;

    try {
      for (const node of orderedNodes) {
        if (node.type === "trigger") {
          await step.run(`log-trigger-${node.id}`, async () => {
            await db
              .insert(workflowStepLogs)
              .values({
                runId,
                userId,
                nodeId: node.id,
                nodeType: node.type,
                status: "succeeded",
                inputJson: triggerPayload,
                outputJson: triggerPayload,
                durationMs: 0,
              })
              .onConflictDoNothing();
          });
          nodeOutputs[node.id] = triggerPayload;
          continue;
        }

        // Evaluate conditional incoming edges (branching & parallel fan-out guard)
        const incoming = incomingByTarget.get(node.id) ?? [];
        if (incoming.length > 0) {
          const anyEdgeActive = incoming.some((edge) => {
            if (skippedNodes.has(edge.source)) return false;
            return evaluateEdgeCondition(edge.condition, nodeOutputs[edge.source]);
          });

          if (!anyEdgeActive) {
            skippedNodes.add(node.id);
            await step.run(`skip-${node.id}`, async () => {
              await db
                .insert(workflowStepLogs)
                .values({
                  runId,
                  userId,
                  nodeId: node.id,
                  nodeType: node.type,
                  status: "skipped",
                  outputJson: { reason: "No incoming conditional edge matched." },
                  durationMs: 0,
                })
                .onConflictDoNothing();
            });
            continue;
          }
        }

        // --- Human Approval (Durable Pause via waitForEvent) ---
        if (node.type === "human_approval") {
          const draftText = extractDraftText(nodeOutputs);

          await step.run(`mark-waiting-${node.id}`, async () => {
            await db
              .update(workflowRuns)
              .set({ status: "waiting_approval" })
              .where(eq(workflowRuns.id, runId));

            await db
              .insert(workflowStepLogs)
              .values({
                runId,
                userId,
                nodeId: node.id,
                nodeType: node.type,
                status: "waiting_approval",
                inputJson: { beforeText: draftText },
              })
              .onConflictDoNothing();
          });

          const approvalEvent = await step.waitForEvent(
            `wait-approval-${node.id}`,
            {
              event: "workflow/approval.submitted",
              timeout: "72h",
              if: `async.data.runId == '${runId}' && async.data.nodeId == '${node.id}' && async.data.userId == '${userId}'`,
            },
          );

          if (!approvalEvent || approvalEvent.data.decision === "rejected") {
            await step.run(`mark-cancelled-${node.id}`, async () => {
              await db
                .update(workflowStepLogs)
                .set({
                  status: "skipped",
                  outputJson: { decision: "rejected" },
                  updatedAt: new Date(),
                })
                .where(
                  and(
                    eq(workflowStepLogs.runId, runId),
                    eq(workflowStepLogs.nodeId, node.id),
                  ),
                );

              await db
                .update(workflowRuns)
                .set({ status: "cancelled", completedAt: new Date() })
                .where(eq(workflowRuns.id, runId));
            });

            return { runId, status: "cancelled", stoppedAt: node.id };
          }

          const { beforeText, afterText } = approvalEvent.data;
          nodeOutputs[node.id] = { approved: true, text: afterText };

          await step.run(`record-approval-${node.id}`, async () => {
            await db
              .update(workflowRuns)
              .set({ status: "running" })
              .where(eq(workflowRuns.id, runId));

            await db
              .update(workflowStepLogs)
              .set({
                status: "succeeded",
                outputJson: { approved: true, edited: beforeText.trim() !== afterText.trim(), text: afterText },
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(workflowStepLogs.runId, runId),
                  eq(workflowStepLogs.nodeId, node.id),
                ),
              );

            // Learn from user's edit: distill rule, embed to pgvector, and link diff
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

        // --- Standard Memoized Node Execution ---
        const result = await step.run(`node-${node.id}`, async () => {
          const started = Date.now();
          try {
            let output: Record<string, unknown> = {};

            if (node.type === "ai_agent") {
              output = await executeAiAgentNode({
                node,
                upstreamOutputs: nodeOutputs,
                personalContext: node.data.usePersonalVault
                  ? personalContext
                  : [],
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

            const stepTokens =
              typeof output.tokensUsed === "number" ? output.tokensUsed : 0;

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
                tokensUsed: stepTokens,
                durationMs: Date.now() - started,
              })
              .onConflictDoNothing();

            return { output, stepTokens };
          } catch (err) {
            const message =
              err instanceof Error ? err.message : "Unknown step error";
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

        nodeOutputs[node.id] = result.output;
        totalTokens += result.stepTokens;
      }

      // 4. Mark run succeeded
      await step.run("mark-succeeded", async () => {
        await db
          .update(workflowRuns)
          .set({
            status: "succeeded",
            totalTokensUsed: totalTokens,
            completedAt: new Date(),
          })
          .where(eq(workflowRuns.id, runId));
      });

      return { runId, status: "succeeded", totalTokens };
    } catch (err) {
      await step.run("mark-failed", async () => {
        await db
          .update(workflowRuns)
          .set({
            status: "failed",
            errorMessage: err instanceof Error ? err.message : "Run failed",
            totalTokensUsed: totalTokens,
            completedAt: new Date(),
          })
          .where(eq(workflowRuns.id, runId));
      });
      throw err;
    }
  },
);
