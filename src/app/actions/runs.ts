"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { workflows, workflowRuns, workflowStepLogs } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { inngest } from "@/lib/inngest/client";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";
import { topologicalSort, CycleDetectedError } from "@/lib/workflow/validate-graph";

export async function triggerWorkflowRun(params: {
  workflowId: string;
  triggerPayload?: Record<string, unknown>;
}): Promise<{ ok: true; runId: string; dispatched: boolean } | { ok: false; error: string }> {
  try {
    const userId = await requireUserId();
    const db = getDb();

    const [workflow] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, params.workflowId), eq(workflows.userId, userId)))
      .limit(1);

    if (!workflow) {
      return { ok: false, error: "Workflow not found." };
    }

    const graph = WorkflowGraphSchema.parse(workflow.graphJson);
    topologicalSort(graph);

    const triggerPayload = params.triggerPayload ?? {
      source: "manual",
      triggeredAt: new Date().toISOString(),
    };

    const [run] = await db
      .insert(workflowRuns)
      .values({
        workflowId: workflow.id,
        userId,
        workflowVersion: workflow.version,
        triggerPayload,
        status: "queued",
      })
      .returning();

    let dispatched = false;
    if (process.env.INNGEST_EVENT_KEY || process.env.NODE_ENV !== "production") {
      try {
        const sent = await inngest.send({
          name: "workflow/run.requested",
          data: {
            runId: run.id,
            workflowId: workflow.id,
            userId,
            triggerPayload,
          },
        });
        dispatched = true;

        const firstEventId = sent.ids?.[0];
        if (firstEventId) {
          await db
            .update(workflowRuns)
            .set({ inngestEventId: firstEventId })
            .where(eq(workflowRuns.id, run.id));
        }
      } catch (err) {
        await db
          .update(workflowRuns)
          .set({
            status: "failed",
            errorMessage:
              err instanceof Error
                ? `Inngest dispatch failed: ${err.message}`
                : "Inngest dispatch failed.",
            completedAt: new Date(),
          })
          .where(eq(workflowRuns.id, run.id));
      }
    } else {
      await db
        .update(workflowRuns)
        .set({
          errorMessage:
            "INNGEST_EVENT_KEY is not set yet. Add it in Coolify to dispatch live durable runs.",
        })
        .where(eq(workflowRuns.id, run.id));
    }

    revalidatePath(`/workflows/${workflow.id}/runs`);
    return { ok: true, runId: run.id, dispatched };
  } catch (err) {
    if (err instanceof CycleDetectedError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not trigger workflow run.",
    };
  }
}

export async function listWorkflowRuns(workflowId: string) {
  const userId = await requireUserId();
  const db = getDb();

  const runs = await db
    .select()
    .from(workflowRuns)
    .where(
      and(eq(workflowRuns.workflowId, workflowId), eq(workflowRuns.userId, userId)),
    )
    .orderBy(desc(workflowRuns.startedAt))
    .limit(20);

  const stepsByRun = new Map<string, (typeof workflowStepLogs.$inferSelect)[]>();
  for (const run of runs) {
    const steps = await db
      .select()
      .from(workflowStepLogs)
      .where(
        and(eq(workflowStepLogs.runId, run.id), eq(workflowStepLogs.userId, userId)),
      )
      .orderBy(asc(workflowStepLogs.createdAt));
    stepsByRun.set(run.id, steps);
  }

  return runs.map((run) => ({
    ...run,
    steps: stepsByRun.get(run.id) ?? [],
  }));
}

export async function submitApprovalDecision(params: {
  workflowId: string;
  runId: string;
  nodeId: string;
  decision: "approved" | "rejected";
  beforeText: string;
  afterText: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const userId = await requireUserId();

    await inngest.send({
      name: "workflow/approval.submitted",
      data: {
        runId: params.runId,
        nodeId: params.nodeId,
        userId,
        decision: params.decision,
        beforeText: params.beforeText,
        afterText: params.afterText,
      },
    });

    revalidatePath(`/workflows/${params.workflowId}/runs`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not submit approval.",
    };
  }
}
