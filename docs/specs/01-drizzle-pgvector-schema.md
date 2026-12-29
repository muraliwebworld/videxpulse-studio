# Technical Spec 01 — Drizzle ORM & `pgvector` Database Schema

> **Product:** VidexPulse Studio (`videxpulse-studio`)
> **Database:** Self-hosted Docker PostgreSQL (`pgvector/pgvector:pg16`)
> **ORM:** Drizzle ORM (`drizzle-orm/node-postgres` + `pg`)
> **Auth:** Better-Auth (Drizzle adapter)
> **Scope:** MVP Week 1 & Week 4 (workflows, runs, step logs, app connections, Personal Twin Context Vault, edit-diff learning loop)

---

## 1. Design Goals

1. **End-to-end TypeScript safety:** Share `WorkflowGraph` (Zod) directly between the database JSONB column, Next.js Server Actions, Vercel AI SDK AI-pilot, and Inngest runner.
2. **Strict per-user isolation:** Every row in every user-owned table carries `userId` and all vector queries filter by `eq(contextMemories.userId, userId)` *before* ranking.
3. **Single-database simplicity:** Keep relational workflow metadata, execution audit logs, and personal vector embeddings inside one PostgreSQL instance with `pgvector`.
4. **MVP-ready, Phase 2/3 extensible:** Support `human_approval` pauses and `custom_code` nodes without requiring breaking migrations later.

---

## 2. Required PostgreSQL Extension

Enable `pgvector` in your first migration (automatically executed when starting `docker-compose.yml` via `/docker-entrypoint-initdb.d/`):

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

> **Embedding Dimension Note:** The schema below defaults to `1536` dimensions (compatible with `text-embedding-3-small`). If you choose a different embedding model (e.g., `768` or `3072`), set `EMBEDDING_DIMENSIONS` consistently across schema, migrations, and the embedding helper.

---

## 3. Shared Graph Contract (`src/lib/workflow/schema.ts`)

```typescript
import { z } from "zod";

export const WorkflowNodeTypeSchema = z.enum([
  "trigger",
  "ai_agent",
  "custom_code",
  "app_action",
  "human_approval",
]);

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1),
  type: WorkflowNodeTypeSchema,
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
  data: z.object({
    label: z.string().min(1),
    provider: z.string().optional(), // "gmail" | "github" | "x" | "notion" | "youtube" | "cron" | "webhook"
    action: z.string().optional(),   // e.g., "draft_reply", "create_issue", "post_thread"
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
});

export const WorkflowGraphSchema = z.object({
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
});

export type WorkflowNodeType = z.infer<typeof WorkflowNodeTypeSchema>;
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;
export type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;
```

---

## 4. Drizzle Schema (`src/db/schema.ts`)

```typescript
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

// --- Enums ---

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
  "tone",        // Writing voice & formatting rules
  "rule",        // Business or personal automation rules
  "edit_diff",   // Distilled preference learned from before/after edits
  "note",        // User-added background knowledge
  "contact",     // Frequent contacts & relationship context
]);

export const connectionStatusEnum = pgEnum("connection_status", [
  "connected",
  "expired",
  "revoked",
]);

// --- Users ---
// Managed by Better-Auth (with Drizzle adapter) plus VidexPulse Studio fields.

export const users = pgTable("users", {
  id: text("id").primaryKey(), // Auth provider user ID (e.g., Clerk user_... or Better-Auth UUID)
  email: text("email").notNull().unique(),
  displayName: text("display_name"),
  defaultToneSummary: text("default_tone_summary"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// --- Workflows ---

export const workflows = pgTable(
  "workflows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    graphJson: jsonb("graph_json").$type<WorkflowGraph>().notNull(),
    status: workflowStatusEnum("status").default("draft").notNull(),
    version: integer("version").default(1).notNull(),
    isShareable: boolean("is_shareable").default(false).notNull(),
    shareSlug: text("share_slug"), // Used for Phase 2 "Fork & Adapt" URLs
    triggerProvider: text("trigger_provider"), // Denormalized for fast webhook/cron lookup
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

// --- App Connections (Composio OAuth) ---

export const appConnections = pgTable(
  "app_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // "github" | "x" | "gmail" | "notion" | "youtube"
    composioConnectionId: text("composio_connection_id").notNull(),
    accountLabel: text("account_label"), // e.g., "@murali" or "user@gmail.com"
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
      .references(() => users.id, { onDelete: "cascade" }),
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
      .references(() => users.id, { onDelete: "cascade" }),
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

// --- Personal Twin Context Vault (pgvector) ---

export const contextMemories = pgTable(
  "context_memories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: memoryKindEnum("kind").notNull(),
    content: text("content").notNull(), // Concise rule/preference or snippet
    sourceWorkflowId: uuid("source_workflow_id").references(() => workflows.id, {
      onDelete: "set null",
    }),
    sourceProvider: text("source_provider"), // e.g., "gmail", "x", "github"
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

// --- Output Diffs ("Learn from my edits" Audit Trail) ---

export const outputDiffs = pgTable(
  "output_diffs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    beforeText: text("before_text").notNull(),
    afterText: text("after_text").notNull(),
    learnedRule: text("learned_rule"), // Distilled summary stored in context_memories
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
```

---

## 5. Key Queries (`src/db/queries/memory.ts`)

### Retrieve Personal Context for a Workflow Run

```typescript
import { and, cosineDistance, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { contextMemories } from "@/db/schema";

export async function fetchPersonalContext(params: {
  userId: string;
  queryEmbedding: number[];
  limit?: number;
  minSimilarity?: number;
}) {
  const { userId, queryEmbedding, limit = 8, minSimilarity = 0.65 } = params;
  const similarity = sql<number>`1 - (${cosineDistance(
    contextMemories.embedding,
    queryEmbedding,
  )})`;

  return db
    .select({
      id: contextMemories.id,
      kind: contextMemories.kind,
      content: contextMemories.content,
      sourceProvider: contextMemories.sourceProvider,
      similarity,
    })
    .from(contextMemories)
    .where(
      and(
        eq(contextMemories.userId, userId),
        eq(contextMemories.isActive, true),
        gt(similarity, minSimilarity),
      ),
    )
    .orderBy((t) => desc(t.similarity))
    .limit(limit);
}
```

> **Note:** Also always fetch up to 3 active `tone` memories for the user regardless of cosine similarity so their core voice rules are never dropped on short prompts.

---

## 6. Security & Retention Checklist

- [ ] Every server action and API route derives `userId` from the verified session, never from request body JSON.
- [ ] Provide a **Memory Vault UI** so users can inspect, disable (`isActive = false`), or delete any learned `context_memories` entry.
- [ ] Strip API keys, OAuth tokens, and secrets before persisting `inputJson` / `outputJson` inside `workflow_step_logs`.
- [ ] Add a retention job (post-MVP) to prune `workflow_step_logs` payloads older than 30–90 days while keeping distilled `context_memories`.
