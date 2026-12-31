import type { WorkflowNodeType } from "./schema";

export type ActionOption = {
  value: string;
  label: string;
  description: string;
};

export type ProviderOption = {
  value: string;
  label: string;
  description: string;
  actions: ActionOption[];
};

const TRIGGER_PROVIDERS: ProviderOption[] = [
  {
    value: "manual",
    label: "Manual",
    description: "Start the workflow manually with the Run button.",
    actions: [
      { value: "on_manual", label: "Manual Run (on_manual)", description: "Triggered when you click Run." },
    ],
  },
  {
    value: "webhook",
    label: "Webhook",
    description: "Start when an external app sends an HTTP POST payload.",
    actions: [
      { value: "on_event", label: "On Webhook Event (on_event)", description: "Receive any JSON payload via webhook." },
    ],
  },
  {
    value: "cron",
    label: "Schedule (Cron)",
    description: "Run automatically on a recurring schedule.",
    actions: [
      { value: "daily", label: "Daily (daily)", description: "Run once every day." },
      { value: "hourly", label: "Hourly (hourly)", description: "Run once every hour." },
      { value: "weekly", label: "Weekly (weekly)", description: "Run once every week." },
    ],
  },
  {
    value: "gmail",
    label: "Gmail",
    description: "Trigger when a new email arrives in your inbox.",
    actions: [
      { value: "on_new_email", label: "On New Email (on_new_email)", description: "Fires for incoming matching emails." },
    ],
  },
  {
    value: "postgresql",
    label: "PostgreSQL",
    description: "Trigger on a new row or scheduled database check.",
    actions: [
      { value: "on_new_row", label: "On New Row (on_new_row)", description: "Fires when a new record is inserted." },
    ],
  },
  {
    value: "firebase",
    label: "Firebase",
    description: "Trigger from a Firebase Cloud Function or Firestore event.",
    actions: [
      { value: "on_new_document", label: "On New Document (on_new_document)", description: "Fires when a Firestore doc is created." },
      { value: "on_new_order", label: "On New Order (on_new_order)", description: "Fires on a new order webhook." },
    ],
  },
  {
    value: "github",
    label: "GitHub",
    description: "Trigger on repository activity.",
    actions: [
      { value: "on_pr_merged", label: "On PR Merged (on_pr_merged)", description: "Fires when a pull request merges." },
      { value: "on_issue_opened", label: "On Issue Opened (on_issue_opened)", description: "Fires when a new issue is created." },
    ],
  },
  {
    value: "youtube",
    label: "YouTube",
    description: "Trigger when a new video is uploaded.",
    actions: [
      { value: "on_new_video", label: "On New Video (on_new_video)", description: "Fires on a new channel upload." },
    ],
  },
];

const AI_AGENT_PROVIDERS: ProviderOption[] = [
  {
    value: "ollama",
    label: "Ollama (Local / Free)",
    description: "Run local or self-hosted open-source models.",
    actions: [
      { value: "generate_draft", label: "Draft Content (generate_draft)", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize (summarize)", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract (classify)", description: "Categorize or pull structured fields." },
    ],
  },
  {
    value: "openrouter",
    label: "OpenRouter",
    description: "Access Claude, Gemini, Llama, DeepSeek & GPT with one key.",
    actions: [
      { value: "generate_draft", label: "Draft Content (generate_draft)", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize (summarize)", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract (classify)", description: "Categorize or pull structured fields." },
    ],
  },
  {
    value: "openai",
    label: "OpenAI",
    description: "Use OpenAI GPT models directly.",
    actions: [
      { value: "generate_draft", label: "Draft Content (generate_draft)", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize (summarize)", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract (classify)", description: "Categorize or pull structured fields." },
    ],
  },
];

const APPROVAL_PROVIDERS: ProviderOption[] = [
  {
    value: "videxpulse",
    label: "VidexPulse Studio",
    description: "Pause durably so you can review and edit before continuing.",
    actions: [
      { value: "wait_for_approval", label: "Wait for Approval (wait_for_approval)", description: "Pauses on the Runs page until approved/rejected." },
    ],
  },
];

const APP_ACTION_PROVIDERS: ProviderOption[] = [
  {
    value: "videxpulse",
    label: "VidexPulse Tools (Built-in)",
    description: "Built-in tools: OCR, CSV export, Vision, Spam, Grammar.",
    actions: [
      {
        value: "ocr_extract_bill",
        label: "OCR Extract Bill → DB (ocr_extract_bill)",
        description: "Parses vendor, amount, currency & saves to PostgreSQL (extracted_records).",
      },
      {
        value: "export_csv",
        label: "Export Bills CSV (export_csv)",
        description: "Generates CSV plus direct download at GET /api/reports/csv.",
      },
      {
        value: "vision_extract",
        label: "Image & Doc Finder (vision_extract)",
        description: "Image upload + custom prompt to identify objects/fields.",
      },
      {
        value: "detect_spam",
        label: "Spam Detector (detect_spam)",
        description: "Heuristic + AI spam scoring (allow / flag / block).",
      },
      {
        value: "rewrite_text",
        label: "Grammar & Rewrite (rewrite_text)",
        description: "Grammar fix & reformatting with Personal Twin tone rules.",
      },
      {
        value: "show_confirmation",
        label: "Show Confirmation (show_confirmation)",
        description: "Records a confirmation message in run logs.",
      },
    ],
  },
  {
    value: "postgresql",
    label: "PostgreSQL (App Database)",
    description: "Save or query records in your self-hosted PostgreSQL database.",
    actions: [
      { value: "save_record", label: "Save Record (save_record)", description: "Insert extracted or workflow data into PostgreSQL." },
      { value: "query_records", label: "Query Records (query_records)", description: "Read saved records from PostgreSQL." },
      { value: "create_table", label: "Create Table (create_table)", description: "Target a new/custom table name (configure in notes)." },
    ],
  },
  {
    value: "firebase",
    label: "Firebase (REST API)",
    description: "Read/write Firestore, Realtime DB, or Cloud Functions.",
    actions: [
      { value: "POST", label: "Create Document (POST)", description: "Write a new document or call a function." },
      { value: "GET", label: "Read Document (GET)", description: "Fetch records from Firestore/RTDB." },
      { value: "PATCH", label: "Update Document (PATCH)", description: "Update fields on an existing document." },
      { value: "DELETE", label: "Delete Document (DELETE)", description: "Remove a document via REST." },
    ],
  },
  {
    value: "http",
    label: "HTTP / Custom REST API",
    description: "Call any external API, Slack/Discord webhook, or backend.",
    actions: [
      { value: "POST", label: "POST Request (POST)", description: "Send JSON payload to an endpoint." },
      { value: "GET", label: "GET Request (GET)", description: "Fetch JSON from an endpoint." },
      { value: "PUT", label: "PUT Request (PUT)", description: "Replace a resource." },
      { value: "PATCH", label: "PATCH Request (PATCH)", description: "Partially update a resource." },
      { value: "DELETE", label: "DELETE Request (DELETE)", description: "Delete a resource." },
    ],
  },
  {
    value: "gmail",
    label: "Gmail (Composio)",
    description: "Connect your Gmail account in /connections.",
    actions: [
      { value: "GMAIL_SEND_EMAIL", label: "Send Email (GMAIL_SEND_EMAIL)", description: "Send a new email or reply." },
      { value: "GMAIL_FETCH_EMAILS", label: "Fetch Emails (GMAIL_FETCH_EMAILS)", description: "Read recent inbox messages." },
      { value: "GMAIL_CREATE_EMAIL_DRAFT", label: "Create Draft (GMAIL_CREATE_EMAIL_DRAFT)", description: "Save a draft without sending." },
    ],
  },
  {
    value: "github",
    label: "GitHub (Composio)",
    description: "Connect your GitHub account in /connections.",
    actions: [
      { value: "GITHUB_CREATE_ISSUE", label: "Create Issue (GITHUB_CREATE_ISSUE)", description: "Open a new repository issue." },
      { value: "GITHUB_LIST_PULL_REQUESTS", label: "List Pull Requests (GITHUB_LIST_PULL_REQUESTS)", description: "Fetch open/merged PRs." },
      { value: "GITHUB_CREATE_AN_ISSUE_COMMENT", label: "Comment on Issue/PR", description: "Post a comment." },
    ],
  },
  {
    value: "x",
    label: "X / Twitter (Composio)",
    description: "Connect your X account in /connections.",
    actions: [
      { value: "TWITTER_CREATION_OF_A_POST", label: "Publish Post", description: "Post a tweet/update." },
    ],
  },
  {
    value: "notion",
    label: "Notion (Composio)",
    description: "Connect your Notion workspace in /connections.",
    actions: [
      { value: "NOTION_CREATE_NOTION_PAGE", label: "Create Page", description: "Add a new page or note." },
      { value: "NOTION_SEARCH_NOTION_PAGE", label: "Search Pages", description: "Search existing pages." },
    ],
  },
  {
    value: "youtube",
    label: "YouTube (Composio)",
    description: "Connect your YouTube channel in /connections.",
    actions: [
      { value: "YOUTUBE_LIST_CHANNEL_VIDEOS", label: "List Channel Videos", description: "Fetch recent uploads." },
    ],
  },
];

const CUSTOM_CODE_PROVIDERS: ProviderOption[] = [
  {
    value: "e2b",
    label: "E2B Sandbox (Phase 2)",
    description: "Isolated microVM for running custom TypeScript/Python.",
    actions: [
      { value: "run_typescript", label: "Run TypeScript (run_typescript)", description: "Execute a sandboxed TS transform." },
    ],
  },
];

export const PROVIDERS_BY_NODE_TYPE: Record<WorkflowNodeType, ProviderOption[]> = {
  trigger: TRIGGER_PROVIDERS,
  ai_agent: AI_AGENT_PROVIDERS,
  human_approval: APPROVAL_PROVIDERS,
  app_action: APP_ACTION_PROVIDERS,
  custom_code: CUSTOM_CODE_PROVIDERS,
};

export function getProvidersForNodeType(type: WorkflowNodeType): ProviderOption[] {
  return PROVIDERS_BY_NODE_TYPE[type] ?? APP_ACTION_PROVIDERS;
}

export function getActionsForProvider(
  type: WorkflowNodeType,
  provider: string | undefined,
): ActionOption[] {
  const list = getProvidersForNodeType(type);
  const found = list.find((p) => p.value === (provider ?? "").toLowerCase());
  return found?.actions ?? [];
}
