import { and, eq } from "drizzle-orm";
import { inngest } from "@/lib/inngest/client";
import { getDb } from "@/db";
import {
  workflows,
  workflowRuns,
  workflowStepLogs,
  outputDiffs,
} from "@/db/schema";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";
import { topologicalSort } from "@/lib/workflow/validate-graph";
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

    // 2. Topological sort (DAG guard)
    const orderedNodes = topologicalSort(workflow.graph);

    // 3. Track per-node outputs
    const nodeOutputs: Record<string, Record<string, unknown>> = {
      trigger: triggerPayload,
    };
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

            // Save raw diff now; Week 4 adds embedding distillation into context_memories
            if (beforeText.trim() !== afterText.trim()) {
              await db.insert(outputDiffs).values({
                userId,
                workflowId,
                runId,
                nodeId: node.id,
                beforeText,
                afterText,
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
                personalContext: [], // Week 4 wires pgvector fetchPersonalContext here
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
