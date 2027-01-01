"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { workflows } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import {
  WorkflowGraphSchema,
  type WorkflowGraph,
} from "@/lib/workflow/schema";
import {
  sanitizeGraph,
  topologicalSort,
  CycleDetectedError,
} from "@/lib/workflow/validate-graph";

export async function listWorkflows() {
  if (!isDatabaseConfigured()) return [];
  const userId = await requireUserId();
  const db = getDb();

  return db
    .select({
      id: workflows.id,
      name: workflows.name,
      description: workflows.description,
      status: workflows.status,
      version: workflows.version,
      updatedAt: workflows.updatedAt,
    })
    .from(workflows)
    .where(eq(workflows.userId, userId))
    .orderBy(desc(workflows.updatedAt));
}

export async function getWorkflow(id: string) {
  const userId = await requireUserId();
  const db = getDb();

  const [row] = await db
    .select()
    .from(workflows)
    .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
    .limit(1);

  return row ?? null;
}

export async function createWorkflow(input?: {
  name?: string;
  description?: string;
  graph?: WorkflowGraph;
}) {
  const userId = await requireUserId();
  const db = getDb();

  const rawGraph = input?.graph ?? { nodes: [], edges: [] };
  const parsed = WorkflowGraphSchema.parse(rawGraph);
  const cleanGraph = sanitizeGraph(parsed);
  topologicalSort(cleanGraph);

  const [created] = await db
    .insert(workflows)
    .values({
      userId,
      name: input?.name?.trim() || "Untitled Workflow",
      description: input?.description?.trim() || "",
      graphJson: cleanGraph,
      status: "draft",
      version: 1,
    })
    .returning();

  revalidatePath("/workflows");
  return created;
}

export async function saveWorkflowGraph(params: {
  id: string;
  name?: string;
  description?: string;
  graph: WorkflowGraph;
}): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  try {
    const userId = await requireUserId();
    const parsed = WorkflowGraphSchema.safeParse(params.graph);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Invalid workflow graph schema. Check node fields and edges.",
      };
    }

    const cleanGraph = sanitizeGraph(parsed.data);
    topologicalSort(cleanGraph);

    const db = getDb();
    const triggerNode = cleanGraph.nodes.find((n) => n.type === "trigger");

    const [updated] = await db
      .update(workflows)
      .set({
        ...(params.name?.trim() ? { name: params.name.trim() } : {}),
        ...(params.description !== undefined ? { description: params.description.trim() } : {}),
        graphJson: cleanGraph,
        triggerProvider: triggerNode?.data.provider ?? null,
        triggerEvent: triggerNode?.data.action ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(workflows.id, params.id), eq(workflows.userId, userId)))
      .returning({ updatedAt: workflows.updatedAt });

    if (!updated) {
      return { ok: false, error: "Workflow not found or access denied." };
    }

    revalidatePath("/workflows");
    revalidatePath(`/studio/${params.id}`);
    return { ok: true, updatedAt: updated.updatedAt.toISOString() };
  } catch (err) {
    if (err instanceof CycleDetectedError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save workflow.",
    };
  }
}

export async function deleteWorkflow(id: string) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .delete(workflows)
    .where(and(eq(workflows.id, id), eq(workflows.userId, userId)));

  revalidatePath("/workflows");
}
