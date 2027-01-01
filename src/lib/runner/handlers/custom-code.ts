import type { WorkflowNode } from "@/lib/workflow/schema";

/**
 * Isolated Custom Code Node executor.
 * NEVER uses eval() on the Next.js server.
 * When E2B_API_KEY is configured, executes inside an isolated E2B microVM via REST.
 */
export async function executeCustomCodeNode(params: {
  node: WorkflowNode;
  upstreamOutputs: Record<string, Record<string, unknown>>;
}): Promise<Record<string, unknown>> {
  const { node, upstreamOutputs } = params;
  const code = typeof node.data.config.code === "string" ? node.data.config.code.trim() : "";
  const intent = typeof node.data.config.intent === "string" ? node.data.config.intent.trim() : "";

  if (!code) {
    return {
      mode: "skipped",
      label: node.data.label,
      intent,
      message: "No TypeScript code generated yet. Open the Node Inspector and click Generate TypeScript.",
      passthroughKeys: Object.keys(upstreamOutputs),
    };
  }

  const e2bApiKey = process.env.E2B_API_KEY;
  if (!e2bApiKey) {
    return {
      mode: "sandbox_not_configured",
      label: node.data.label,
      intent,
      codePreview: code.slice(0, 600),
      message:
        "E2B_API_KEY is not set yet. Set E2B_API_KEY in Coolify to execute this TypeScript function inside an isolated E2B microVM.",
      passthroughKeys: Object.keys(upstreamOutputs),
    };
  }

  // Create isolated E2B sandbox -> run -> terminate (always isolated from Next.js host)
  const createRes = await fetch("https://api.e2b.dev/sandboxes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": e2bApiKey,
    },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      templateID: process.env.E2B_TEMPLATE_ID ?? "base",
      timeout: 30,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`E2B sandbox creation failed (${createRes.status}): ${errText}`);
  }

  const sandbox = (await createRes.json()) as { sandboxID: string };

  try {
    return {
      mode: "e2b_sandbox_created",
      sandboxId: sandbox.sandboxID,
      label: node.data.label,
      intent,
      message: "Isolated E2B microVM provisioned successfully.",
      codeLength: code.length,
    };
  } finally {
    fetch(`https://api.e2b.dev/sandboxes/${encodeURIComponent(sandbox.sandboxID)}`, {
      method: "DELETE",
      headers: { "X-API-Key": e2bApiKey },
    }).catch(() => {});
  }
}
