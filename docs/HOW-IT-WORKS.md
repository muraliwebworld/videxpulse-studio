# How VidexPulse Studio Works

This guide explains every concept in the **Studio Canvas**, **Node Inspector**, **Personal Twin Vault**, **multi-provider AI setup**, **custom APIs (like Firebase)**, and **how AI-Pilot turns plain English into a runnable workflow**.

---

## 1. What Are the 5 Node Types & What Does "Action" Mean?

Every workflow is a **left-to-right pipeline of nodes** connected by lines (edges). When a workflow runs, data flows from left to right.

Each node has three key fields in the **Node Inspector**:

| Field | What It Means | Example |
| --- | --- | --- |
| **Label** | Friendly name shown on the card (for humans only) | `"Save Lead to Firebase"` |
| **Provider** | *Which service/tool* this node talks to | `"gmail"`, `"firebase"`, `"http"`, `"ollama"`, `"openrouter"`, `"github"` |
| **Action** | *What exact operation* to perform on that service | `"send_reply"`, `"GMAIL_SEND_EMAIL"`, `"create_document"`, `"POST"` |

Think of it like a sentence:
> **Provider** (`gmail`) → **Action** (`send_reply`) = *"On Gmail, send a reply."*
> **Provider** (`firebase`) → **Action** (`POST`) = *"On Firebase, create/write a document via REST API."*

### The 5 Node Types
1. **Trigger** — *When* does the workflow start? (Manual Run button, Schedule/Cron, Webhook from Firebase/Stripe/GitHub, or new Gmail email).
2. **AI Agent** — Sends upstream data + your instructions to an AI model (OpenAI, OpenRouter, Ollama, or any custom OpenAI-compatible API) to summarize, classify, extract fields, or draft replies.
3. **Human Approval** — **Pauses the workflow safely** (for hours or days via Inngest) so *you* can review and edit the AI output before anything is sent or written.
4. **App Action** — Performs a real action in an external app:
   - Via **Composio OAuth** (`gmail`, `github`, `x`, `notion`, `youtube`)
   - Or directly via **HTTP / REST API** (`http`, `firebase`, `webhook`) — works with **any API on the internet**.
5. **Custom Code** — Reserved for Phase 2 isolated E2B sandboxes (filtering, transforming JSON, currency conversion).

---

## 2. What Is the "Personal Twin Vault"?

Standard tools like n8n are **stateless**: every time an AI step runs, it forgets your preferences, writing style, and rules unless you copy-paste a huge prompt into every single node.

The **Personal Twin Vault** is your **private memory database** stored in PostgreSQL (`pgvector`, scoped strictly to your `user_id`):
- It stores your **tone** (*"Keep replies under 4 sentences, friendly, no fluff"*), **rules** (*"Always ask before offering discounts"*), **notes**, and **learned preferences from your edits**.
- Whenever a node has **Use Personal Twin Vault** checked in the Node Inspector, VidexPulse Studio automatically pulls the most relevant memories and injects them into the AI node's system prompt.

### Concrete Example: "Learn from My Edits"
1. **Run 1:** AI Agent drafts a formal 3-paragraph email reply.
2. **Human Approval:** You edit it down to 3 short, direct lines with `"Thanks, Murali"` and click **Approve & Resume**.
3. **Behind the scenes:** VidexPulse saves the `before` vs `after` diff in `output_diffs` (live now in Week 2). In Week 4, it distills that diff into a rule (*"Prefers short 3-line replies signed 'Thanks, Murali'"*), embeds it into `pgvector`, and injects it into future runs automatically.

---

## 3. Connecting ANY AI Provider (OpenAI, OpenRouter, Ollama, or Custom)

VidexPulse Studio uses a unified OpenAI-compatible client ([`src/lib/ai/provider.ts`](../src/lib/ai/provider.ts)), so **one set of environment variables works with almost every AI provider**.

| Provider | Env Vars to Set |
| --- | --- |
| **OpenAI** | `AI_PROVIDER=openai`<br>`AI_API_KEY=sk-...`<br>`AI_MODEL=gpt-4o-mini` |
| **OpenRouter** *(access Claude, Gemini, Llama, DeepSeek with 1 key)* | `AI_PROVIDER=openrouter`<br>`AI_API_KEY=sk-or-...`<br>`AI_MODEL=openai/gpt-4o-mini` *(or `anthropic/claude-3.5-sonnet`, `google/gemini-2.0-flash-001`, etc.)* |
| **Ollama** *(free, local/self-hosted)* | `AI_PROVIDER=ollama`<br>`AI_BASE_URL=http://localhost:11434/v1` *(or your Coolify Ollama URL)*<br>`AI_MODEL=llama3.2` |
| **Any Custom Provider** *(Groq, Together, DeepSeek, LM Studio, vLLM, etc.)* | `AI_PROVIDER=groq` *(any custom name)*<br>`AI_BASE_URL=https://api.groq.com/openai/v1`<br>`AI_API_KEY=gsk_...`<br>`AI_MODEL=llama-3.3-70b-versatile` |

You can also override `provider` or `model` per node in the node config later. If no AI key is configured yet, AI Agent nodes run safely in **simulated mode** so you can test the entire workflow flow first.

---

## 4. Integrating APIs Like Firebase (Firestore, Auth, Cloud Functions)

You do **not** need a pre-built Composio connector to integrate **Firebase** or any custom API.

### Pattern A: Trigger a Workflow *From* Firebase
1. In your Firebase Cloud Function (or app backend), when a new document/order/signup happens, send a `POST` request to your VidexPulse webhook endpoint *(or Inngest event API)* with the JSON payload.
2. That payload enters the **Trigger** node and becomes available to every downstream node.

### Pattern B: Read/Write Firebase *From* an App Action Node
In [src/lib/runner/handlers/app-action.ts](../src/lib/runner/handlers/app-action.ts), setting **Provider** to `firebase`, `http`, or `webhook` calls any REST endpoint directly!

Example **Node Config** for writing a document to **Firebase Firestore REST API**:
```json
{
  "url": "https://firestore.googleapis.com/v1/projects/YOUR_PROJECT_ID/databases/(default)/documents/leads?key=YOUR_WEB_API_KEY",
  "method": "POST",
  "headers": {
    "Authorization": "Bearer YOUR_FIREBASE_ID_TOKEN"
  },
  "body": {
    "fields": {
      "summary": { "stringValue": "New lead from email" },
      "status": { "stringValue": "new" }
    }
  }
}
```

Works identically for:
- **Firebase Realtime Database:** `https://YOUR_DB.firebaseio.com/leads.json`
- **Firebase Cloud Functions:** `https://us-central1-YOUR_PROJECT.cloudfunctions.net/processOrder`
- **Discord / Slack Webhooks**, **Supabase REST**, **Airtable**, **Notion API**, or **your own backend API**.

*(Tip: Keep secrets out of workflow JSON in production — a future credential vault table will store encrypted API tokens separately from node configs.)*

---

## 5. How AI-Pilot Turns Plain English Into a Workflow (Week 3)

When you type a requirement into the **AI-Pilot Sidebar**:

```text
1. You type:
   "When a new order arrives from Firebase, ask AI to write a thank-you email
    in my tone, pause for my approval, then send it via Gmail."

2. Backend sends your prompt + connected apps + Personal Twin tone rules
   to your configured AI provider (OpenAI / OpenRouter / Ollama / custom).

3. The AI returns STRICT JSON matching WorkflowGraphSchema (Zod):
   {
     "nodes": [
       { "id": "trigger-1", "type": "trigger",        "provider": "firebase", "action": "on_new_order" },
       { "id": "ai-1",      "type": "ai_agent",       "provider": "openrouter", "usePersonalVault": true },
       { "id": "approve-1", "type": "human_approval", "provider": "videxpulse", "action": "wait_for_approval" },
       { "id": "gmail-1",   "type": "app_action",     "provider": "gmail",    "action": "GMAIL_SEND_EMAIL" }
     ],
     "edges": [
       { "source": "trigger-1", "target": "ai-1" },
       { "source": "ai-1",      "target": "approve-1" },
       { "source": "approve-1", "target": "gmail-1" }
     ]
   }

4. Client validates it (no cycles, valid edges), auto-lays it out left-to-right,
   and renders it live on your React Flow canvas.

5. You click "Validate & Save" -> saved to PostgreSQL.
6. You click "Run" (or a webhook fires) -> Inngest runs each node step-by-step
   and logs every output/error under "Runs".
```

---

## 6. Three End-to-End Real-World Examples

### Example 1 — Firebase Order → AI Thank-You → Approval → Gmail
- **Trigger** (`firebase` / `on_new_order`) — receives `{ customerName, email, item, amount }`
- **AI Agent** (`openrouter` / `generate_draft`, **Vault ON**) — drafts a warm thank-you note matching your tone
- **Human Approval** (`videxpulse` / `wait_for_approval`) — pauses on `/workflows/[id]/runs` so you can tweak the draft
- **App Action** (`gmail` / `GMAIL_SEND_EMAIL`) — sends the approved email

### Example 2 — Unread Client Email → Summary → Save to Firebase Firestore
- **Trigger** (`gmail` / `on_new_email`) — new email arrives
- **AI Agent** (`ollama` / `summarize`, **Vault ON**) — extracts `{ client, urgency, summary, nextStep }`
- **App Action** (`firebase` / `POST`) — writes the structured summary into your Firestore `client_tickets` collection

### Example 3 — GitHub PR Merged → Draft Release Post → X (Twitter)
- **Trigger** (`github` / `on_pr_merged`) — receives PR title, diff summary, and link
- **AI Agent** (`openai` / `generate_thread`, **Vault ON**) — writes a short founder-style announcement thread
- **Human Approval** (`videxpulse` / `wait_for_approval`) — you review before anything goes public
- **App Action** (`x` / `TWITTER_CREATION_OF_A_POST`) — publishes the approved thread
