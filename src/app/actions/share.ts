"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appConnections, contextMemories, workflows } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import type { WorkflowGraph } from "@/lib/workflow/schema";

const PROVIDER_FALLBACKS: Record<string, string> = {
  openai: "ollama",
  openrouter: "ollama",
  notion: "postgresql",
  firebase: "postgresql",
};

export async function enableWorkflowSharing(workflowId: string): Promise<
  | { ok: true; slug: string }
  | { ok: false; error: string }
> {
  try {
    const userId = await requireUserId();
    const db = getDb();

    const [existing] = await db
      .select({ id: workflows.id, shareSlug: workflows.shareSlug })
      .from(workflows)
      .where(and(eq(workflows.id, workflowId), eq(workflows.userId, userId)))
      .limit(1);

    if (!existing) return { ok: false, error: "Workflow not found." };

    const slug =
      existing.shareSlug ||
      `vp-${crypto.randomBytes(5).toString("hex")}`;

    await db
      .update(workflows)
      .set({ isShareable: true, shareSlug: slug, updatedAt: new Date() })
      .where(and(eq(workflows.id, workflowId), eq(workflows.userId, userId)));

    revalidatePath(`/studio/${workflowId}`);
    return { ok: true, slug };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not enable sharing.",
    };
  }
}

export async function disableWorkflowSharing(workflowId: string) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .update(workflows)
    .set({ isShareable: false, updatedAt: new Date() })
    .where(and(eq(workflows.id, workflowId), eq(workflows.userId, userId)));

  revalidatePath(`/studio/${workflowId}`);
}

export async function forkAndAdaptWorkflow(slug: string): Promise<
  | { ok: true; workflowId: string; adaptations: string[] }
  | { ok: false; error: string }
> {
  try {
    const userId = await requireUserId();
    const db = getDb();

    const [source] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.shareSlug, slug), eq(workflows.isShareable, true)))
      .limit(1);

    if (!source) {
      return { ok: false, error: "Shared workflow not found or no longer public." };
    }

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
        .limit(3),
    ]);

    const connected = new Set(connections.map((c) => c.provider.toLowerCase()));
    const builtIn = new Set(["manual", "webhook", "cron", "videxpulse", "postgresql", "http", "ollama", "e2b"]);
    const adaptations: string[] = [];

    const sourceGraph = source.graphJson as WorkflowGraph;
    const adaptedNodes = sourceGraph.nodes.map((node) => {
      const provider = (node.data.provider ?? "").toLowerCase();
      let nextProvider = node.data.provider;
      const nextConfig = { ...(node.data.config ?? {}) };

      if (provider && !builtIn.has(provider) && !connected.has(provider)) {
        const fallback = PROVIDER_FALLBACKS[provider];
        if (fallback) {
          nextProvider = fallback;
          adaptations.push(
            `Node "${node.data.label}": remapped "${provider}" → "${fallback}" (since "${provider}" isn't connected yet).`,
          );
        } else {
          adaptations.push(
            `Node "${node.data.label}": connect "${provider}" in /connections to activate.`,
          );
        }
      }

      if (node.type === "ai_agent" && node.data.usePersonalVault && toneRows.length > 0) {
        adaptations.push(
          `Node "${node.data.label}": linked to ${toneRows.length} Personal Twin tone rule(s).`,
        );
      }

      return {
        ...node,
        data: {
          ...node.data,
          provider: nextProvider,
          config: nextConfig,
        },
      };
    });

    const [created] = await db
      .insert(workflows)
      .values({
        userId,
        name: `${source.name} (Forked)`,
        description: source.description,
        graphJson: { nodes: adaptedNodes, edges: sourceGraph.edges },
        status: "draft",
        version: 1,
      })
      .returning({ id: workflows.id });

    revalidatePath("/workflows");
    return { ok: true, workflowId: created.id, adaptations };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not fork workflow.",
    };
  }
}
