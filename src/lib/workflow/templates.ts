import type { WorkflowGraph } from "./schema";

export const STARTER_WORKFLOW_GRAPH: WorkflowGraph = {
  nodes: [
    {
      id: "trigger-1",
      type: "trigger",
      position: { x: 80, y: 180 },
      data: {
        label: "New Unread Client Email",
        provider: "gmail",
        action: "on_new_email",
        config: { query: "is:unread label:clients" },
        usePersonalVault: false,
      },
    },
    {
      id: "ai-draft-1",
      type: "ai_agent",
      position: { x: 380, y: 180 },
      data: {
        label: "Summarize & Draft Reply",
        provider: "openai",
        action: "generate_draft",
        config: {
          instructions:
            "Summarize the email in 2 bullets and draft a concise reply matching my Personal Twin tone.",
          outputKey: "draft",
        },
        usePersonalVault: true,
      },
    },
    {
      id: "approve-1",
      type: "human_approval",
      position: { x: 680, y: 180 },
      data: {
        label: "Review & Learn from Edits",
        provider: "videxpulse",
        action: "wait_for_approval",
        config: {
          promptMessage: "Check this draft before saving/sending. Any edits teach your Personal Twin.",
          editableField: "draft",
        },
        usePersonalVault: true,
      },
    },
    {
      id: "gmail-save-1",
      type: "app_action",
      position: { x: 980, y: 180 },
      data: {
        label: "Send Approved Reply",
        provider: "gmail",
        action: "send_reply",
        config: {},
        usePersonalVault: false,
      },
    },
  ],
  edges: [
    { id: "e-1", source: "trigger-1", target: "ai-draft-1" },
    { id: "e-2", source: "ai-draft-1", target: "approve-1" },
    { id: "e-3", source: "approve-1", target: "gmail-save-1" },
  ],
};
