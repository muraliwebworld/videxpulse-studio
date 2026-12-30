# VidexPulse Studio

Adaptive AI workflow automation workspace for solo creators and developers. Instead of static, stateless templates, VidexPulse Studio pairs a visual **React Flow** canvas with a private **Personal Twin Context Vault** (`pgvector`), an **AI-Pilot** prompt-to-graph sidebar, and durable **Inngest** execution.

- **How It Works Guide (with Firebase & AI-Pilot examples):** [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md)
- **Product & Roadmap Plan:** [PLAN.md](PLAN.md)
- **Technical Specs:** [docs/specs/](docs/specs/)
  - [01 — Drizzle ORM & `pgvector` Schema](docs/specs/01-drizzle-pgvector-schema.md)
  - [02 — AI-Pilot Graph API & System Prompt](docs/specs/02-ai-pilot-graph-api-and-prompt.md)
  - [03 — Inngest Durable Graph Runner](docs/specs/03-inngest-graph-runner.md)

---

## Architecture & Tech Stack

| Layer | Technology | Status |
| --- | --- | --- |
| **Framework & UI** | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 | Week 1 ✅ |
| **Visual Canvas** | React Flow (`@xyflow/react`) + Custom Nodes | Week 1 ✅ |
| **Auth** | Better-Auth (Drizzle adapter, email/password) | Week 1 ✅ |
| **Database & Vector Memory** | Self-hosted Docker PostgreSQL (`pgvector/pgvector:pg18`) + Drizzle ORM (`node-postgres`) | Week 1 ✅ |
| **Schema & DAG Validation** | Zod (`WorkflowGraphSchema`) + Kahn's topological sort | Week 1 ✅ |
| **App Connectors & Runner** | Composio (OAuth) + Inngest durable execution | Week 2 ✅ |
| **AI-Pilot Sidebar** | Multi-provider (`openai`, `openrouter`, `ollama`, custom) | Week 3 ✅ |
| **Productivity Tool Kit** | Bill OCR → DB/CSV, Vision Finder, Spam Detector, Grammar Fixer | ✅ |
| **Personal Twin Vault** | `pgvector` HNSW similarity + "Learn from my edits" loop | Week 4 (Planned) |

---

## Project Structure

```text
├── docker-compose.yml              # Local Postgres 18 + pgvector container
├── drizzle/
│   └── 0000_enable_pgvector.sql    # Enables pgvector extension on first boot
├── docs/specs/                     # Detailed technical specs (01, 02, 03)
├── PLAN.md                         # Product strategy & 4-week MVP roadmap
└── src/
    ├── app/
    │   ├── actions/workflows.ts    # Validated Server Actions (CRUD + DAG check)
    │   ├── api/auth/[...all]/      # Better-Auth Next.js handler
    │   ├── sign-in/                # Sign-in / Sign-up UI
    │   ├── workflows/              # Authenticated workflows dashboard
    │   └── studio/[id]/            # Interactive canvas (/studio/demo works without DB)
    ├── components/studio/          # React Flow canvas & custom node cards
    ├── db/                         # Drizzle schema, pg Pool client, memory queries
    └── lib/                        # Better-Auth config, Zod schema, DAG validator
```

---

## Environment Variables

Copy `.env.example` to `.env.local` for local dev, or configure these in **Coolify → Environment Variables**:

| Variable | Required | Description | Example |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (`pgvector` enabled) | `postgresql://videxpulse:CHANGE_ME_STRONG_PASSWORD@localhost:5432/videxpulse` |
| `BETTER_AUTH_SECRET` | Yes | Random 32+ byte secret for signing auth sessions | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Yes | Public base URL of the app (no trailing slash) | `http://localhost:3000` (or `https://studio.yourdomain.com`) |
| `NEXT_PUBLIC_APP_URL` | Yes | Same public base URL exposed to the browser client | `http://localhost:3000` (or `https://studio.yourdomain.com`) |
| `COMPOSIO_API_KEY` | Week 2+ | OAuth integrations (GitHub, X, Gmail, Notion, YouTube) | *(leave empty in Week 1)* |
| `INNGEST_EVENT_KEY` | Week 2+ | Durable workflow execution event key | *(leave empty in Week 1)* |
| `INNGEST_SIGNING_KEY` | Week 2+ | Inngest webhook signing secret | *(leave empty in Week 1)* |
| `AI_PROVIDER` | Week 2+ | `openai`, `openrouter`, `ollama`, or any custom provider name (e.g. `groq`) | `openrouter` |
| `AI_BASE_URL` | Optional | Custom OpenAI-compatible base URL (required for `custom` & remote `ollama`) | `http://localhost:11434/v1` |
| `AI_API_KEY` | Week 2+ | API key for the active provider (not needed for local `ollama`) | `sk-or-...` |
| `AI_MODEL` | Optional | Model name for the active provider | `llama3.2` / `gpt-4o-mini` |
| `OPENAI_API_KEY` | Optional | Shorthand fallback if `AI_PROVIDER` is empty | *(leave empty if using `AI_API_KEY`)* |

---

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env.local
   # Generate a secret and set BETTER_AUTH_SECRET in .env.local:
   openssl rand -base64 32
   ```

3. **Start local PostgreSQL + `pgvector` via Docker:**
   ```bash
   npm run db:up
   ```
   *(Runs `pgvector/pgvector:pg18` on port `5432` with persistent volume `videxpulse_pgdata` and automatically runs `drizzle/0000_enable_pgvector.sql`.)*

4. **Push the Drizzle schema:**
   ```bash
   npm run db:push
   ```

5. **Run the development server:**
   ```bash
   npm run dev
   ```

6. **Verify:**
   - Open `http://localhost:3000/studio/demo` to test the React Flow canvas immediately (no DB required).
   - Open `http://localhost:3000/sign-in` to create an account via Better-Auth and save workflows to PostgreSQL (`/workflows`).

### Useful Scripts

| Command | Action |
| --- | --- |
| `npm run dev` | Start Next.js dev server |
| `npm run typecheck` | Run TypeScript strict type checking |
| `npm run build` | Build production bundle |
| `npm run db:up` | Start local Docker Postgres + `pgvector` |
| `npm run db:down` | Stop Docker Postgres (data persists in volume) |
| `npm run db:logs` | Tail Postgres container logs |
| `npm run db:push` | Push Drizzle schema to `DATABASE_URL` |
| `npm run db:generate` | Generate SQL migration files in `drizzle/` |
| `npm run db:studio` | Open Drizzle Studio DB browser |

---

## Deploy on Coolify (from GitHub)

Repository: `https://github.com/muraliwebworld/videxpulse-studio`

### 1. Provision PostgreSQL with `pgvector` in Coolify
1. In your Coolify project, click **+ New → Database → PostgreSQL**.
2. Set the Docker image to **`pgvector/pgvector:pg18`** (so the `pgvector` extension is pre-installed).
3. Start the database and copy the **Internal Database URL** (e.g., `postgresql://postgres:PASSWORD@<service-name>:5432/postgres`).
4. Open the database **Terminal** in Coolify once and enable `pgvector`:
   ```bash
   psql -U postgres -d postgres -c "CREATE EXTENSION IF NOT EXISTS vector;"
   ```

### 2. Create the Next.js Application in Coolify
1. In the same Coolify project, click **+ New → Public/Private Repository → GitHub**.
2. Select **`muraliwebworld/videxpulse-studio`** and branch **`main`**.
3. Configure build settings (**Dockerfile**):
   - **Build Pack:** `Dockerfile` *(uses the repo's multi-stage `Dockerfile` so `devDependencies` like `drizzle-kit` / `esbuild@0.18.20` are excluded from the runtime image — avoids CVE-2023-45288)*
   - **Dockerfile Location:** `/Dockerfile`
   - **Exposed Port:** `3000`
4. Set your **Domain** (e.g., `https://studio.yourdomain.com`).

### 3. Add Environment Variables in Coolify
In your app's **Environment Variables** tab, add:
- `DATABASE_URL` = *(Internal Database URL from Step 1)*
- `BETTER_AUTH_SECRET` = *(output of `openssl rand -base64 32`)*
- `BETTER_AUTH_URL` = `https://studio.yourdomain.com`
- `NEXT_PUBLIC_APP_URL` = `https://studio.yourdomain.com` *(mark available at **Build Time** so the browser client picks it up)*
- `RAILPACK_NODE_VERSION` = `26.15.1` *(optional — Railpack also reads `.nvmrc` and `package.json` `engines`)*

### 4. Deploy & Push Schema
1. Click **Deploy** in Coolify and wait for the build to complete.
2. Once the database is reachable (either temporarily enabled public/tunneled or via a one-off container on the same network), push the schema from your machine:
   ```bash
   DATABASE_URL="postgresql://USER:PASS@HOST:PORT/DB" npm run db:push
   ```
3. Visit `https://studio.yourdomain.com/sign-in` to verify Better-Auth registration and workflow persistence.

---

## Roadmap
- **Week 1 (Done):** Next.js App Router, React Flow canvas, Zod + DAG validator, Better-Auth, self-hosted Docker Postgres + `pgvector` schema, Coolify-ready config.
- **Week 2:** Composio OAuth (GitHub, X, Gmail, Notion, YouTube) + Inngest durable workflow runner.
- **Week 3:** Live **AI-Pilot** sidebar (`POST /api/ai-pilot/graph` via Vercel AI SDK `streamObject`).
- **Week 4:** **Personal Twin** Context Vault (`pgvector`) + `human_approval` edit-diff learning loop.
