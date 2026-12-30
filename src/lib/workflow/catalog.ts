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
      { value: "on_manual", label: "Manual Run", description: "Triggered when you click Run." },
    ],
  },
  {
    value: "webhook",
    label: "Webhook",
    description: "Start when an external app sends an HTTP POST payload.",
    actions: [
      { value: "on_event", label: "On Webhook Event", description: "Receive any JSON payload via webhook." },
    ],
  },
  {
    value: "cron",
    label: "Schedule (Cron)",
    description: "Run automatically on a recurring schedule.",
    actions: [
      { value: "daily", label: "Daily", description: "Run once every day." },
      { value: "hourly", label: "Hourly", description: "Run once every hour." },
      { value: "weekly", label: "Weekly", description: "Run once every week." },
    ],
  },
  {
    value: "gmail",
    label: "Gmail",
    description: "Trigger when a new email arrives in your inbox.",
    actions: [
      { value: "on_new_email", label: "On New Email", description: "Fires for incoming matching emails." },
    ],
  },
  {
    value: "firebase",
    label: "Firebase",
    description: "Trigger from a Firebase Cloud Function or Firestore event.",
    actions: [
      { value: "on_new_document", label: "On New Document", description: "Fires when a Firestore doc is created." },
      { value: "on_new_order", label: "On New Order", description: "Fires on a new order webhook." },
    ],
  },
  {
    value: "github",
    label: "GitHub",
    description: "Trigger on repository activity.",
    actions: [
      { value: "on_pr_merged", label: "On PR Merged", description: "Fires when a pull request merges." },
      { value: "on_issue_opened", label: "On Issue Opened", description: "Fires when a new issue is created." },
    ],
  },
  {
    value: "youtube",
    label: "YouTube",
    description: "Trigger when a new video is uploaded.",
    actions: [
      { value: "on_new_video", label: "On New Video", description: "Fires on a new channel upload." },
    ],
  },
];

const AI_AGENT_PROVIDERS: ProviderOption[] = [
  {
    value: "openrouter",
    label: "OpenRouter",
    description: "Access Claude, Gemini, Llama, DeepSeek & GPT with one key.",
    actions: [
      { value: "generate_draft", label: "Draft Content", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract", description: "Categorize or pull structured fields." },
    ],
  },
  {
    value: "openai",
    label: "OpenAI",
    description: "Use OpenAI GPT models directly.",
    actions: [
      { value: "generate_draft", label: "Draft Content", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract", description: "Categorize or pull structured fields." },
    ],
  },
  {
    value: "ollama",
    label: "Ollama (Local / Free)",
    description: "Run local or self-hosted open-source models.",
    actions: [
      { value: "generate_draft", label: "Draft Content", description: "Write an email, post, or reply." },
      { value: "summarize", label: "Summarize", description: "Condense text into concise bullets." },
      { value: "classify", label: "Classify / Extract", description: "Categorize or pull structured fields." },
    ],
  },
];

const APPROVAL_PROVIDERS: ProviderOption[] = [
  {
    value: "videxpulse",
    label: "VidexPulse Studio",
    description: "Pause durably so you can review and edit before continuing.",
    actions: [
      { value: "wait_for_approval", label: "Wait for Approval", description: "Pauses on the Runs page until approved/rejected." },
    ],
  },
];

const APP_ACTION_PROVIDERS: ProviderOption[] = [
  {
    value: "videxpulse",
    label: "VidexPulse Tools (Built-in)",
    description: "Zero-config productivity tools (OCR, CSV, Vision, Spam, Grammar).",
    actions: [
      { value: "ocr_extract_bill", label: "OCR Extract Bill → DB", description: "Extract merchant, amount, currency & save to Postgres." },
      { value: "export_csv", label: "Export Bills CSV", description: "Generate a CSV report of saved bill records." },
      { value: "vision_extract", label: "Image & Doc Finder", description: "Identify objects or extract fields from an image." },
      { value: "detect_spam", label: "Spam Detector", description: "Score users, comments, or emails for spam." },
      { value: "rewrite_text", label: "Grammar & Rewrite", description: "Fix grammar and reformat text in your tone." },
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
      { value: "POST", label: "POST Request", description: "Send JSON payload to an endpoint." },
      { value: "GET", label: "GET Request", description: "Fetch JSON from an endpoint." },
      { value: "PUT", label: "PUT Request", description: "Replace a resource." },
      { value: "PATCH", label: "PATCH Request", description: "Partially update a resource." },
      { value: "DELETE", label: "DELETE Request", description: "Delete a resource." },
    ],
  },
  {
    value: "gmail",
    label: "Gmail (Composio)",
    description: "Connect your Gmail account in /connections.",
    actions: [
      { value: "GMAIL_SEND_EMAIL", label: "Send Email", description: "Send a new email or reply." },
      { value: "GMAIL_FETCH_EMAILS", label: "Fetch Emails", description: "Read recent inbox messages." },
      { value: "GMAIL_CREATE_EMAIL_DRAFT", label: "Create Draft", description: "Save a draft without sending." },
    ],
  },
  {
    value: "github",
    label: "GitHub (Composio)",
    description: "Connect your GitHub account in /connections.",
    actions: [
      { value: "GITHUB_CREATE_ISSUE", label: "Create Issue", description: "Open a new repository issue." },
      { value: "GITHUB_LIST_PULL_REQUESTS", label: "List Pull Requests", description: "Fetch open/merged PRs." },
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
      { value: "run_typescript", label: "Run TypeScript", description: "Execute a sandboxed TS transform." },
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
