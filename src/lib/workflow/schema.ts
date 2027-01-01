import { z } from "zod";

export const WorkflowNodeTypeSchema = z.enum([
  "trigger",
  "ai_agent",
  "custom_code",
  "app_action",
  "human_approval",
]);

export const EdgeConditionOperatorSchema = z.enum([
  "equals",
  "not_equals",
  "contains",
  "gt",
  "lt",
  "exists",
  "is_true",
  "is_false",
]);

export const EdgeConditionSchema = z.object({
  field: z.string().min(1),
  operator: EdgeConditionOperatorSchema,
  value: z.string().optional(),
});

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1),
  type: WorkflowNodeTypeSchema,
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
  data: z.object({
    label: z.string().min(1),
    provider: z.string().optional(),
    action: z.string().optional(),
    config: z.record(z.string(), z.unknown()).default({}),
    usePersonalVault: z.boolean().default(true),
  }),
});

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
  label: z.string().optional(),
  condition: EdgeConditionSchema.optional(),
});

export const WorkflowGraphSchema = z.object({
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
});

export type WorkflowNodeType = z.infer<typeof WorkflowNodeTypeSchema>;
export type EdgeConditionOperator = z.infer<typeof EdgeConditionOperatorSchema>;
export type EdgeCondition = z.infer<typeof EdgeConditionSchema>;
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;
export type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;
