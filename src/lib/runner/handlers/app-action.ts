import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appConnections } from "@/db/schema";
import {
  executeComposioAction,
  isComposioConfigured,
} from "@/lib/composio";
import type { WorkflowNode } from "@/lib/workflow/schema";

export async function executeAppActionNode(params: {
  userId: string;
  node: WorkflowNode;
  upstreamOutputs: Record<string, Record<string, unknown>>;
}): Promise<Record<string, unknown>> {
  const { userId, node, upstreamOutputs } = params;
  const provider = node.data.provider ?? "unknown";
  const action = node.data.action ?? "execute";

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
