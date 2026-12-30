import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import type { WorkflowGraph } from "@/lib/workflow/schema";

export const EMBEDDING_DIMENSIONS = 1536;

// --- Better-Auth Core Tables ---

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  defaultToneSummary: text("default_tone_summary"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// --- VidexPulse Studio Enums ---

export const workflowStatusEnum = pgEnum("workflow_status", [
  "draft",
  "active",
  "paused",
  "archived",
]);

export const runStatusEnum = pgEnum("run_status", [
  "queued",
  "running",
  "waiting_approval",
  "succeeded",
  "failed",
  "cancelled",
]);

export const stepStatusEnum = pgEnum("step_status", [
  "pending",
  "running",
  "waiting_approval",
  "succeeded",
  "failed",
  "skipped",
]);

export const memoryKindEnum = pgEnum("memory_kind", [
  "tone",
  "rule",
  "edit_diff",
  "note",
  "contact",
]);

export const connectionStatusEnum = pgEnum("connection_status", [
  "connected",
  "expired",
  "revoked",
]);

// --- Workflows ---

export const workflows = pgTable(
  "workflows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    graphJson: jsonb("graph_json").$type<WorkflowGraph>().notNull(),
    status: workflowStatusEnum("status").default("draft").notNull(),
    version: integer("version").default(1).notNull(),
    isShareable: boolean("is_shareable").default(false).notNull(),
    shareSlug: text("share_slug"),
    triggerProvider: text("trigger_provider"),
    triggerEvent: text("trigger_event"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("workflows_user_id_idx").on(t.userId),
    index("workflows_status_idx").on(t.userId, t.status),
    uniqueIndex("workflows_share_slug_idx").on(t.shareSlug),
  ],
);

// --- App Connections (Composio OAuth — Week 2) ---

export const appConnections = pgTable(
  "app_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    composioConnectionId: text("composio_connection_id").notNull(),
    accountLabel: text("account_label"),
    status: connectionStatusEnum("status").default("connected").notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("app_connections_user_provider_idx").on(t.userId, t.provider, t.composioConnectionId),
    index("app_connections_user_id_idx").on(t.userId),
  ],
);

// --- Workflow Runs ---

export const workflowRuns = pgTable(
  "workflow_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    inngestEventId: text("inngest_event_id"),
    workflowVersion: integer("workflow_version").notNull(),
    triggerPayload: jsonb("trigger_payload").$type<Record<string, unknown>>().default({}).notNull(),
    status: runStatusEnum("status").default("queued").notNull(),
    errorMessage: text("error_message"),
    totalTokensUsed: integer("total_tokens_used").default(0).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("workflow_runs_user_id_idx").on(t.userId),
    index("workflow_runs_workflow_id_idx").on(t.workflowId),
    index("workflow_runs_status_idx").on(t.userId, t.status),
  ],
);

// --- Per-Node Step Logs ---

export const workflowStepLogs = pgTable(
  "workflow_step_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    nodeType: text("node_type").notNull(),
    status: stepStatusEnum("status").default("pending").notNull(),
    inputJson: jsonb("input_json").$type<Record<string, unknown>>(),
    outputJson: jsonb("output_json").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    tokensUsed: integer("tokens_used").default(0).notNull(),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("workflow_step_logs_run_id_idx").on(t.runId),
    index("workflow_step_logs_user_id_idx").on(t.userId),
    uniqueIndex("workflow_step_logs_run_node_idx").on(t.runId, t.nodeId),
  ],
);

// --- Personal Twin Context Vault (pgvector — Week 4) ---

export const contextMemories = pgTable(
  "context_memories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: memoryKindEnum("kind").notNull(),
    content: text("content").notNull(),
    sourceWorkflowId: uuid("source_workflow_id").references(() => workflows.id, {
      onDelete: "set null",
    }),
    sourceProvider: text("source_provider"),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().default({}).notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("context_memories_user_kind_idx").on(t.userId, t.kind, t.isActive),
    index("context_memories_embedding_hnsw_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);

// --- Output Diffs ("Learn from my edits" Audit Trail — Week 4) ---

export const outputDiffs = pgTable(
  "output_diffs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    beforeText: text("before_text").notNull(),
    afterText: text("after_text").notNull(),
    learnedRule: text("learned_rule"),
    memoryId: uuid("memory_id").references(() => contextMemories.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("output_diffs_user_id_idx").on(t.userId),
    index("output_diffs_workflow_id_idx").on(t.workflowId),
  ],
);

// --- Extracted Bills / Receipts (Matches VidexPulseExpenseTracker Android schema) ---

export const extractedRecords = pgTable(
  "extracted_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceWorkflowId: uuid("source_workflow_id").references(() => workflows.id, {
      onDelete: "set null",
    }),
    sourceType: text("source_type").default("manual").notNull(), // "ocr_text" | "vision" | "email" | "webhook" | "manual"
    merchantName: text("merchant_name").notNull(),
    amount: text("amount").notNull(), // Stored as fixed decimal string for exact currency math
    currency: text("currency").default("INR").notNull(),
    billingCycle: text("billing_cycle").default("Monthly").notNull(),
    category: text("category").default("General").notNull(),
    isRecurring: boolean("is_recurring").default(false).notNull(),
    receiptDate: text("receipt_date"), // ISO YYYY-MM-DD
    nextRenewalDate: text("next_renewal_date"), // ISO YYYY-MM-DD
    confidence: text("confidence").default("0.50").notNull(),
    rawText: text("raw_text").default("").notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("extracted_records_user_id_idx").on(t.userId),
    index("extracted_records_user_date_idx").on(t.userId, t.receiptDate),
  ],
);
