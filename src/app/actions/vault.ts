"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDatabaseConfigured } from "@/db";
import { contextMemories, outputDiffs } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { embedText } from "@/lib/ai/memory";

const MemoryKindSchema = z.enum(["tone", "rule", "edit_diff", "note", "contact"]);

export type MemoryKind = z.infer<typeof MemoryKindSchema>;

export async function listVaultMemories() {
  if (!isDatabaseConfigured()) return [];
  const userId = await requireUserId();
  const db = getDb();

  return db
    .select({
      id: contextMemories.id,
      kind: contextMemories.kind,
      content: contextMemories.content,
      sourceProvider: contextMemories.sourceProvider,
      isActive: contextMemories.isActive,
      createdAt: contextMemories.createdAt,
    })
    .from(contextMemories)
    .where(eq(contextMemories.userId, userId))
    .orderBy(desc(contextMemories.createdAt))
    .limit(100);
}

export async function listOutputDiffs() {
  if (!isDatabaseConfigured()) return [];
  const userId = await requireUserId();
  const db = getDb();

  return db
    .select({
      id: outputDiffs.id,
      nodeId: outputDiffs.nodeId,
      beforeText: outputDiffs.beforeText,
      afterText: outputDiffs.afterText,
      learnedRule: outputDiffs.learnedRule,
      createdAt: outputDiffs.createdAt,
    })
    .from(outputDiffs)
    .where(eq(outputDiffs.userId, userId))
    .orderBy(desc(outputDiffs.createdAt))
    .limit(50);
}

export async function addVaultMemory(input: {
  kind: string;
  content: string;
  sourceProvider?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const userId = await requireUserId();
    const kind = MemoryKindSchema.parse(input.kind);
    const content = input.content.trim();
    if (content.length < 3) {
      return { ok: false, error: "Please enter at least 3 characters." };
    }

    const embedding = await embedText(content);
    const db = getDb();

    await db.insert(contextMemories).values({
      userId,
      kind,
      content,
      sourceProvider: input.sourceProvider?.trim() || null,
      embedding,
      isActive: true,
    });

    revalidatePath("/vault");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not save memory.",
    };
  }
}

export async function toggleVaultMemory(id: string, isActive: boolean) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .update(contextMemories)
    .set({ isActive, updatedAt: new Date() })
    .where(and(eq(contextMemories.id, id), eq(contextMemories.userId, userId)));

  revalidatePath("/vault");
}

export async function deleteVaultMemory(id: string) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .delete(contextMemories)
    .where(and(eq(contextMemories.id, id), eq(contextMemories.userId, userId)));

  revalidatePath("/vault");
}
