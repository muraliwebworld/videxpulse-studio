# VidexPulse AI Workflow — Product & Engineering Plan

> **Source basis:** Analysis of the discussion from **pages 6–12** of the provided AI workflow research document.
> **Target stack:** TypeScript / Next.js (App Router)
> **Target audience:** Solo creators and developers
> **Status:** Name confirmed (**VidexPulse Studio**) — Core technical specs drafted (`docs/specs/`)

---

## 1. Product Name Suggestions (Starting with `VidexPulse...`)

Since the product differentiates itself from static tools like n8n through **adaptive per-user memory, self-assembling workflows, and developer-friendly custom TypeScript nodes**, here are stronger branding options than `videxpulse-ai-workflow`:

| Name | Positioning | Best If You Want To Emphasize |
| --- | --- | --- |
| **VidexPulse Studio** *(Top Pick)* | Adaptive AI workspace where creators & devs build living workflows | Premium, broad appeal beyond "just another n8n clone"; covers canvas, AI-pilot, and memory vault |
| **VidexPulse Forge** *(Runner-Up for Devs)* | Forging custom AI workflows + sandboxed TypeScript nodes | Developer ergonomics, custom code generation, and hands-on building |
| **VidexPulse Flow** | Instant clarity for visual workflow automation | SEO discoverability and immediate familiarity for n8n/Make switchers |
| **VidexPulse Twin** | Every user gets a "Personal Twin" that learns their voice and rules | The sharpest differentiation around the `pgvector` Context Vault & edit-learning loop |
| **VidexPulse Weave** | Weaving apps, MCP tools, memory, and code into adaptive pipelines | Multi-tool orchestration, MCP ecosystem, and Fork & Adapt links |
| **VidexPulse Morph** | Workflows that morph to fit each user's tools and style | One-click **Fork & Adapt** remapping and self-healing execution |

**Recommendation:** Use **VidexPulse Studio** as the primary product name (repo/package: `videxpulse-studio`), and use **"Your Personal Twin"** as the signature feature name inside the product.

---

## 2. Strategic Analysis (Pages 6–12)

### Core Thesis
Traditional workflow tools (like n8n, Zapier, and Make) rely on **static, shared template libraries** and **stateless runs**. Every workflow starts from zero, breaks loudly when an API payload changes, and forces solo creators to wrestle with JSON while locking developers inside rigid no-code sandboxes.

To make **VidexPulse** genuinely unique for every user, the platform shifts from *"a blank node canvas"* to an **Adaptive AI Workspace** built on:
- **Adaptive User Context:** Every user has a private memory layer that learns their style, preferences, frequent contacts, and business rules.
- **Self-Assembling Workflows:** Natural language generates live visual graphs, custom code nodes, and tool-remapped templates automatically.

### The 5 Differentiating Pillars ("Unfair Advantage")

| Pillar | What Standard Tools Do | What VidexPulse Does | Priority |
| --- | --- | --- | --- |
| **1. "Personal Twin" Context Vault** | Stateless; users re-prompt tone & rules in every node | Private `pgvector` memory layer automatically injected into AI nodes; logs `before` vs `after` diffs when users edit AI outputs (emails, tweets, code) to learn their voice | **MVP (Week 4)** |
| **2. Prompt-to-Graph AI-Pilot** | Users manually drag & wire 10–20 nodes | Plain-English chat sidebar streams validated Zod/JSON graphs directly onto the React Flow canvas | **MVP (Week 3)** |
| **3. AI-Generated Custom Code Nodes** | Rigid nodes or manual JS/Python boilerplate | Users describe transforms in English (e.g., *"Filter non-invoice emails and convert currency to INR"*); AI writes type-safe TypeScript executed in an isolated sandbox (E2B / Cloudflare Workers) | **Post-MVP (Phase 2)** |
| **4. One-Click "Fork & Adapt" URLs** | Static template imports that break on missing apps | Shared links inspect the new user's connected apps & Context Vault, remapping nodes automatically (e.g., Notion → Obsidian, Gmail → Outlook) | **Post-MVP (Phase 2)** |
| **5. Self-Healing Nodes + Zero-Config MCP + Shadow Learning** | Red error logs; manually coded API connectors; manual discovery | Auto-Fix Agent diagnoses failures, patches mappings in a sandbox, and asks for 1-click approval; MCP connectors dynamically expose tools; optional browser/desktop observer proposes automations from repetitive habits | **Post-MVP (Phase 3)** |

---

## 3. Technical Architecture & Stack

Using modern open-source and TypeScript-native primitives lets 90% of engineering effort focus on the **adaptive AI and memory layer** rather than rebuilding a canvas or job queue.

| Layer | Technology | Role & Why It Fits |
| --- | --- | --- |
| **Framework & UI** | Next.js (App Router) + Tailwind CSS + `shadcn/ui` | Full-stack TypeScript speed with Server Actions for workflow mutations |
| **Visual Node Canvas** | React Flow (`@xyflow/react`) | Industry-standard node canvas with custom React components per node type |
| **AI Orchestration** | Vercel AI SDK (`ai`) + Mastra | `streamObject` / `generateObject` for live canvas graph generation; Mastra for durable agent steps & memory |
| **Durable Execution & Cron** | Inngest *(alt: Trigger.dev)* | TypeScript-native step durability, retries, webhooks, schedules, and `step.waitForEvent()` for human approvals |
| **OAuth & App Actions** | Composio *(alt: Nango)* | Instant OAuth connections across 250+ apps (starting with GitHub, X/Twitter, Gmail, Notion, YouTube) |
| **Sandboxed Code Execution** | E2B Code Interpreter SDK *(alt: Cloudflare Workers)* | Isolated microVMs for running AI-generated TypeScript/Python transformation nodes safely |
| **Database & Vector Memory** | Self-hosted Docker PostgreSQL + Drizzle ORM + `pgvector` | Local-first Postgres (`pgvector/pgvector:pg18`) with zero cloud limits, full privacy, and end-to-end TypeScript safety; easily swap to any Postgres host later via `DATABASE_URL` |
| **Auth** | Better-Auth | Self-hosted TypeScript-native auth with Drizzle adapter and strict per-user isolation for every Context Vault |

### High-Level System Flow

```mermaid
flowchart LR
    U["User (Creator / Dev)"] --> UI["Next.js + React Flow Canvas"]
    U --> CP["AI-Pilot Sidebar (Vercel AI SDK)"]
    CP -- "streamObject (WorkflowGraphSchema)" --> UI
    UI -- "Save / Publish (Server Actions)" --> DB[("PostgreSQL + pgvector (Drizzle)")]
    T["Trigger (Webhook / Cron / App Event)"] --> ING["Inngest Durable Runner"]
    ING -- "1. Fetch personal context" --> DB
    ING -- "2. Topological sort & step.run()" --> N{"Node Type"}
    N -- "app_action" --> COMP["Composio (OAuth Apps)"]
    N -- "ai_agent" --> MAS["Mastra + LLM"]
    N -- "custom_code" --> E2B["E2B Isolated Sandbox"]
    N -- "human_approval" --> HITL["waitForEvent() + Diff Capture"]
    HITL -- "Store edit embedding (Learn from edits)" --> DB
```

---

## 4. Core Data Contracts & Execution Design

### A. Unified Workflow JSON Schema (Zod)

A single Zod schema acts as the contract between **React Flow**, **PostgreSQL persistence**, **Inngest execution**, and the **Vercel AI SDK AI-pilot** (`streamObject` / `generateObject`).

> *Note: In the source PDF (pp. 10–11), three lines of the sample snippet were clipped on the right margin. The schema below completes those lines and includes `human_approval`, which is referenced in the execution loop on page 11.*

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
  id: z.string(),
  type: WorkflowNodeTypeSchema,
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string(),
    provider: z.string().optional(), // e.g., "gmail", "github", "x", "notion", "youtube"
    action: z.string().optional(),   // e.g., "send_email", "create_issue"
    config: z.record(z.any()),
    usePersonalVault: z.boolean().default(true), // Injects user's style profile & rules
  }),
});

export const WorkflowEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
});

export const WorkflowGraphSchema = z.object({
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
});

export type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;
```

### B. Minimal Database Schema Outline (Drizzle ORM + `pgvector`)

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `users` | Auth identity & settings | `id`, `email`, `created_at` |
| `workflows` | Saved workflow definitions | `id`, `user_id`, `name`, `description`, `graph_json` (JSONB), `status` (`draft`/`active`), `is_shareable`, `updated_at` |
| `workflow_runs` | Execution history & status | `id`, `workflow_id`, `user_id`, `trigger_payload`, `status`, `started_at`, `completed_at` |
| `workflow_step_logs` | Per-node results & errors | `id`, `run_id`, `node_id`, `input_json`, `output_json`, `error`, `duration_ms` |
| `context_memories` | Personal Twin vector vault | `id`, `user_id`, `kind` (`tone`/`rule`/`edit_diff`/`note`), `content`, `metadata_json`, `embedding` (`vector`), `created_at` |
| `output_diffs` | Before/after feedback loop | `id`, `user_id`, `workflow_id`, `node_id`, `before_text`, `after_text`, `created_at` |
| `app_connections` | Connected OAuth accounts | `id`, `user_id`, `provider`, `composio_connection_id`, `status` |

### C. Durable Execution Loop (Inngest + Personal Context)

When a trigger fires (e.g., new YouTube video upload, GitHub PR, or scheduled cron):
1. **Fetch Context:** Query `pgvector` (`context_memories`) for the user's preferences, tone profile, past edit diffs, and relevant notes (scoped strictly by `user_id`).
2. **Validate & Topological Sort:** Validate the graph as a DAG (reject cycles in MVP) and walk `edges` from `trigger` nodes to leaf nodes.
3. **Execute Step-by-Step:** Wrap each node execution in `inngest.step.run(node.id, ...)` so if step 4 fails due to an API rate limit, steps 1–3 are memoized and never re-run or waste LLM tokens.
4. **Pause for Human Approval & Learn from Edits:**
   - For `human_approval` nodes, pause via `inngest.step.waitForEvent(...)`.
   - When the user approves or tweaks the generated draft before sending, save the `before` vs `after` diff into `output_diffs`, generate an embedding of the learned preference, and store it in `context_memories` to refine future runs.

---

## 5. Phased Implementation Roadmap

### Phase 1: 4-Week MVP (Validate Core Loop)

#### Week 1 — Foundation & Visual Canvas
- Initialize Next.js (App Router), TypeScript, Tailwind CSS, and `shadcn/ui`.
- Set up **Self-hosted Docker PostgreSQL** (`pgvector/pgvector:pg18`) with Drizzle ORM (`node-postgres`) and `pgvector` auto-enabled on container init.
- Wire authentication with **Better-Auth** (Drizzle adapter) and strict per-user data scoping.
- Build the basic React Flow canvas supporting custom node components and saving/loading `WorkflowGraphSchema` JSON.
- **Exit criteria:** Authenticated user can create, drag, connect, save, and reload a valid workflow graph.

#### Week 2 — 5 Essential Connectors & Durable Runner
- Integrate Composio OAuth for 5 high-value creator/developer apps: **GitHub, X/Twitter, Gmail, Notion, YouTube** *(plus optional Google Sheets / Web Scraper from the initial roadmap)*.
- Implement topological sort and wire Inngest to execute linear 3-node workflows step-by-step with run logs.
- **Exit criteria:** A real trigger (e.g., new GitHub event or manual test) runs a 3-node workflow end-to-end with memoized step retries.

#### Week 3 — AI-Pilot Sidebar (Prompt-to-Graph)
- Build the chat sidebar powered by Vercel AI SDK (`streamObject`) using `WorkflowGraphSchema`.
- Support creating new workflows and modifying existing canvas nodes from plain English (e.g., *"Every morning, summarize my unread client emails using my saved tone guide and draft replies"*).
- Add a clean graph validator and auto-layout (e.g., Dagre/ELK) so AI-generated nodes never overlap.
- **Exit criteria:** Plain-English prompt streams a clean, valid, runnable node graph directly onto the canvas.

#### Week 4 — "Personal Twin" Context Vault & Edit-Learning Loop
- Implement `context_memories` and `output_diffs` with embeddings and similarity search (`pgvector`).
- Add `human_approval` node UI using Inngest `step.waitForEvent()`.
- Capture `before` vs `after` user edits and feed them back into future `ai_agent` node prompts when `usePersonalVault: true`.
- **Exit criteria:** Editing an AI-generated draft measurably updates the user's style profile and influences the next workflow run.

---

### Phase 2: Creator & Developer Differentiation (Weeks 5–8)
- **AI-Generated Custom Code Nodes (E2B Sandbox):** Natural-language prompt → type-safe TypeScript function generated inside a visual node, tested and executed in an isolated E2B microVM.
- **One-Click "Fork & Adapt" URLs:** Shareable workflow links that inspect the recipient's connected Composio apps and Context Vault, automatically remapping incompatible nodes before opening the canvas.
- **Branching & Conditional Edges:** Extend the runner beyond linear graphs to support conditional routing and parallel fan-out safely.

---

### Phase 3: Autonomous & Ecosystem Scale (Post-Launch)
- **Self-Healing "Auto-Fix Agent":** Intercept failed steps, diagnose API/schema errors, propose a patched mapping tested in a sandbox, and prompt for one-click approval.
- **Zero-Config MCP Ecosystem:** Discover and invoke external tools dynamically via Model Context Protocol instead of relying solely on fixed connectors.
- **Opt-In "Shadow" Learning Observer:** Lightweight browser extension or desktop observer that (with explicit user permission) spots repetitive manual tasks and proposes custom workflows.

---

## 6. Key Risks & Guardrails

| Risk | Mitigation |
| --- | --- |
| **Untrusted AI-generated code** | Never `eval()` generated TypeScript on the Next.js server; execute strictly inside isolated microVMs (E2B) or Cloudflare Workers with timeouts and memory limits |
| **Cross-user memory leakage** | Enforce `user_id` scoping on every `pgvector` similarity query and server action; allow users to view, edit, and delete learned memories |
| **Malformed AI-generated graphs** | Validate every AI-pilot output with `WorkflowGraphSchema` and run cycle detection + auto-layout before applying to the canvas |
| **Unbounded LLM / API costs** | Memoize every completed step via `inngest.step.run()`, cap max nodes per workflow, and add per-run token budgets |
| **Noisy "learn from edits" memory** | Summarize diffs into concise style rules rather than blindly stuffing raw drafts into every prompt; let users toggle `usePersonalVault` per node |

---

## 7. Technical Specs (Completed)

The three core specifications from the source document (page 12) are ready in `docs/specs/`:
1. [01-drizzle-pgvector-schema.md](docs/specs/01-drizzle-pgvector-schema.md) — Shared Zod contract, Drizzle ORM + `pgvector` schema, HNSW index, and `fetchPersonalContext` query.
2. [02-ai-pilot-graph-api-and-prompt.md](docs/specs/02-ai-pilot-graph-api-and-prompt.md) — `POST /api/ai-pilot/graph` route using Vercel AI SDK `streamObject`, VidexPulse Studio system prompt, and DAG sanitization.
3. [03-inngest-graph-runner.md](docs/specs/03-inngest-graph-runner.md) — Inngest durable runner, Kahn's topological sort, `step.run()` memoization, `step.waitForEvent()` human approval, and the "Learn from my edits" loop.
