import type { WorkflowNode } from "@/lib/workflow/schema";

export async function executeCustomCodeNode(params: {
  node: WorkflowNode;
  upstreamOutputs: Record<string, Record<string, unknown>>;
}): Promise<Record<string, unknown>> {
  // Never eval() untrusted or AI-generated code on the Next.js server.
  // Phase 2 wires E2B microVMs here for isolated TypeScript execution.
  return {
    mode: "sandbox_pending",
    label: params.node.data.label,
    intent: params.node.data.config.intent ?? "",
    message:
      "Custom Code nodes execute in isolated E2B sandboxes (Phase 2). Passing upstream data through safely.",
    passthroughKeys: Object.keys(params.upstreamOutputs),
  };
}
