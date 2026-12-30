"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { contextMemories, extractedRecords } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import {
  analyzeImageWithPrompt,
  detectSpamContent,
  extractBillStructured,
  rewriteAndFixText,
} from "@/lib/tools/productivity";

export async function listExtractedRecords() {
  if (!isDatabaseConfigured()) return [];
  const userId = await requireUserId();
  const db = getDb();

  return db
    .select()
    .from(extractedRecords)
    .where(eq(extractedRecords.userId, userId))
    .orderBy(desc(extractedRecords.createdAt))
    .limit(50);
}

export async function extractAndSaveBill(rawText: string) {
  const userId = await requireUserId();
  const parsed = await extractBillStructured(rawText);
  const db = getDb();

  const [saved] = await db
    .insert(extractedRecords)
    .values({
      userId,
      sourceType: "ocr_text",
      merchantName: parsed.merchantName,
      amount: parsed.amount.toFixed(2),
      currency: parsed.currency,
      billingCycle: parsed.billingCycle,
      category: parsed.category,
      isRecurring: parsed.isRecurring,
      receiptDate: parsed.receiptDate,
      nextRenewalDate: parsed.nextRenewalDate,
      confidence: parsed.confidence.toFixed(2),
      rawText: parsed.rawText.slice(0, 4000),
      metadataJson: { engine: parsed.engine },
    })
    .returning();

  revalidatePath("/tools");
  return { parsed, saved };
}

export async function deleteExtractedRecord(id: string) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .delete(extractedRecords)
    .where(
      and(eq(extractedRecords.id, id), eq(extractedRecords.userId, userId)),
    );

  revalidatePath("/tools");
}

export async function runVisionTool(params: {
  imageDataUrl: string;
  prompt: string;
}) {
  await requireUserId();
  return analyzeImageWithPrompt(params);
}

export async function runSpamTool(params: { text: string; author?: string }) {
  await requireUserId();
  return detectSpamContent(params);
}

export async function runRewriteTool(params: { text: string; goal: string }) {
  const userId = await requireUserId();
  const db = getDb();
  const toneRows = await db
    .select({ content: contextMemories.content })
    .from(contextMemories)
    .where(
      and(
        eq(contextMemories.userId, userId),
        eq(contextMemories.isActive, true),
        eq(contextMemories.kind, "tone"),
      ),
    )
    .limit(5);

  return rewriteAndFixText({
    text: params.text,
    goal: params.goal,
    toneRules: toneRows.map((r) => r.content),
  });
}
