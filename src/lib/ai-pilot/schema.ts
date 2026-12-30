import { z } from "zod";
import { WorkflowGraphSchema } from "@/lib/workflow/schema";

export const AiPilotGraphRequestSchema = z.object({
  prompt: z.string().min(3).max(2000),
  mode: z.enum(["create", "modify"]).default("create"),
  currentGraph: WorkflowGraphSchema.optional(),
  workflowName: z.string().optional(),
});

export const AiPilotGraphResponseSchema = z.object({
  workflowName: z.string().min(1).max(80),
  summary: z.string(),
  missingConnections: z.array(z.string()).default([]),
  graph: WorkflowGraphSchema,
});

export type AiPilotGraphResponse = z.infer<typeof AiPilotGraphResponseSchema>;
