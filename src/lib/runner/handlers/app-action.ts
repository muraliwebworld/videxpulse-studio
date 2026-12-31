import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appConnections } from "@/db/schema";
import {
  executeComposioAction,
  isComposioConfigured,
} from "@/lib/composio";
import { extractedRecords } from "@/db/schema";
import {
  analyzeImageWithPrompt,
  detectSpamContent,
  extractBillStructured,
  formatRecordsCsv,
  rewriteAndFixText,
} from "@/lib/tools/productivity";
import type { WorkflowNode } from "@/lib/workflow/schema";

/**
 * Supports two integration modes:
 * 1. Direct REST / HTTP API (provider: "http" or "firebase")
 *    Works with ANY REST API — Firebase Firestore REST API, Supabase REST,
 *    Slack/Discord webhooks, custom backends, etc.
 * 2. Composio OAuth actions (provider: "gmail", "github", "x", "notion", "youtube")
 */
export async function executeAppActionNode(params: {
  userId: string;
  node: WorkflowNode;
  upstreamOutputs: Record<string, Record<string, unknown>>;
}): Promise<Record<string, unknown>> {
  const { userId, node, upstreamOutputs } = params;
  const provider = (node.data.provider ?? "unknown").toLowerCase();
  const action = node.data.action ?? "execute";

  // --- Mode 0: Built-In VidexPulse Productivity Tools ---
  if (provider === "videxpulse") {
    const rawText =
      typeof node.data.config.text === "string"
        ? node.data.config.text
        : JSON.stringify(upstreamOutputs);

    if (action === "ocr_extract_bill") {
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
        .returning({ id: extractedRecords.id });

      return { ...parsed, recordId: saved.id };
    }

    if (action === "vision_extract") {
      const imageDataUrl =
        typeof node.data.config.imageDataUrl === "string"
          ? node.data.config.imageDataUrl
          : "";
      const prompt =
        typeof node.data.config.prompt === "string"
          ? node.data.config.prompt
          : "Identify all objects and key text fields in this image.";
      if (!imageDataUrl) {
        return { mode: "error", message: "Missing config.imageDataUrl." };
      }
      return analyzeImageWithPrompt({ imageDataUrl, prompt });
    }

    if (action === "detect_spam") {
      const author =
        typeof node.data.config.author === "string"
          ? node.data.config.author
          : undefined;
      return detectSpamContent({ text: rawText, author });
    }

    if (action === "rewrite_text") {
      const goal =
        typeof node.data.config.goal === "string"
          ? node.data.config.goal
          : "Fix grammar mistakes and rewrite clearly.";
      return rewriteAndFixText({ text: rawText, goal });
    }

    if (action === "export_csv") {
      const db = getDb();
      const rows = await db
        .select()
        .from(extractedRecords)
        .where(eq(extractedRecords.userId, userId));
      return {
        rowCount: rows.length,
        csv: formatRecordsCsv(rows),
        downloadUrl: "/api/reports/csv",
      };
    }

    if (action === "show_confirmation") {
      return {
        mode: "confirmed",
        message:
          typeof node.data.config.message === "string" && node.data.config.message.trim()
            ? node.data.config.message.trim()
            : "Workflow completed successfully.",
        upstreamKeys: Object.keys(upstreamOutputs),
      };
    }
  }

  // --- Mode 0b: Direct PostgreSQL App Database Actions ---
  if (provider === "postgresql" || provider === "postgres") {
    const db = getDb();
    if (action === "query_records") {
      const rows = await db
        .select()
        .from(extractedRecords)
        .where(eq(extractedRecords.userId, userId))
        .limit(50);
      return { mode: "live", provider: "postgresql", rowCount: rows.length, rows };
    }

    return {
      mode: "live",
      provider: "postgresql",
      action,
      message:
        action === "create_table"
          ? "Custom tables are managed via Drizzle migrations. Records are saved in extracted_records."
          : "Record data passed to PostgreSQL handler.",
      upstreamKeys: Object.keys(upstreamOutputs),
    };
  }

  // --- Mode 1: Direct HTTP / Firebase REST API ---
  if (provider === "http" || provider === "firebase" || provider === "webhook") {
    const url =
      typeof node.data.config.url === "string" ? node.data.config.url.trim() : "";
    const method = (
      typeof node.data.config.method === "string"
        ? node.data.config.method
        : action.toUpperCase() === "GET"
          ? "GET"
          : "POST"
    ).toUpperCase();

    if (!url) {
      return {
        mode: "simulated",
        provider,
        action,
        message:
          'Add config.url (e.g. a Firebase Firestore REST URL or webhook URL) to execute this HTTP action live.',
        receivedKeys: Object.keys(upstreamOutputs),
      };
    }

    const customHeaders =
      typeof node.data.config.headers === "object" && node.data.config.headers
        ? (node.data.config.headers as Record<string, string>)
        : {};

    const body =
      method === "GET" || method === "HEAD"
        ? undefined
        : JSON.stringify(
            node.data.config.body !== undefined
              ? node.data.config.body
              : { upstream: upstreamOutputs },
          );

    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...customHeaders,
      },
      body,
    });

    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text
    }

    if (!res.ok) {
      throw new Error(`${provider} ${method} ${url} failed (${res.status}): ${text}`);
    }

    return {
      mode: "live",
      provider,
      action,
      status: res.status,
      response: parsed,
    };
  }

  // --- Mode 2: Composio OAuth Connectors ---
  if (!isComposioConfigured()) {
    return {
      mode: "simulated",
      provider,
      action,
      message: `Dry-run: set COMPOSIO_API_KEY and connect ${provider} under /connections to execute live.`,
      receivedKeys: Object.keys(upstreamOutputs),
    };
  }

  const db = getDb();
  const [conn] = await db
    .select()
    .from(appConnections)
    .where(
      and(
        eq(appConnections.userId, userId),
        eq(appConnections.provider, provider),
        eq(appConnections.status, "connected"),
      ),
    )
    .limit(1);

  if (!conn) {
    throw new Error(
      `No connected ${provider} account found. Connect it at /connections before running this step.`,
    );
  }

  const input = {
    ...(typeof node.data.config.params === "object" && node.data.config.params
      ? (node.data.config.params as Record<string, unknown>)
      : {}),
    upstream: upstreamOutputs,
  };

  return executeComposioAction({
    connectedAccountId: conn.composioConnectionId,
    userId,
    actionName: action,
    input,
  });
}
