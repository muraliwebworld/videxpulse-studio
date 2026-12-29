export type SupportedProvider = {
  id: "github" | "x" | "gmail" | "notion" | "youtube";
  name: string;
  composioAppName: string;
  description: string;
  sampleActions: string[];
};

export const SUPPORTED_PROVIDERS: SupportedProvider[] = [
  {
    id: "gmail",
    name: "Gmail",
    composioAppName: "gmail",
    description: "Read unread threads, summarize client emails, and send replies.",
    sampleActions: ["GMAIL_FETCH_EMAILS", "GMAIL_SEND_EMAIL"],
  },
  {
    id: "github",
    name: "GitHub",
    composioAppName: "github",
    description: "Watch PRs/issues, draft release notes, and comment on reviews.",
    sampleActions: ["GITHUB_CREATE_ISSUE", "GITHUB_LIST_PULL_REQUESTS"],
  },
  {
    id: "x",
    name: "X (Twitter)",
    composioAppName: "twitter",
    description: "Turn blog posts, commits, or videos into threads in your tone.",
    sampleActions: ["TWITTER_CREATION_OF_A_POST"],
  },
  {
    id: "notion",
    name: "Notion",
    composioAppName: "notion",
    description: "Log meeting summaries, content ideas, and workflow outputs.",
    sampleActions: ["NOTION_CREATE_NOTION_PAGE", "NOTION_SEARCH_NOTION_PAGE"],
  },
  {
    id: "youtube",
    name: "YouTube",
    composioAppName: "youtube",
    description: "Trigger pipelines from new uploads and summarize transcripts.",
    sampleActions: ["YOUTUBE_LIST_CHANNEL_VIDEOS"],
  },
];

export function isComposioConfigured(): boolean {
  return Boolean(process.env.COMPOSIO_API_KEY);
}

const COMPOSIO_BASE = "https://backend.composio.dev/api/v2";

export async function initiateComposioConnection(params: {
  userId: string;
  provider: SupportedProvider;
  redirectUrl: string;
}): Promise<{ connectionId: string; redirectUrl?: string }> {
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) {
    throw new Error(
      "COMPOSIO_API_KEY is not configured yet. Add it in Coolify/env to enable live OAuth.",
    );
  }

  const res = await fetch(`${COMPOSIO_BASE}/connectedAccounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      entityId: params.userId,
      appName: params.provider.composioAppName,
      redirectUri: params.redirectUrl,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Composio connection failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    connectedAccountId?: string;
    id?: string;
    redirectUrl?: string;
  };

  return {
    connectionId: data.connectedAccountId ?? data.id ?? `${params.provider.id}-pending`,
    redirectUrl: data.redirectUrl,
  };
}

export async function executeComposioAction(params: {
  connectedAccountId: string;
  userId: string;
  actionName: string;
  input: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) {
    throw new Error("COMPOSIO_API_KEY is not configured.");
  }

  const res = await fetch(
    `${COMPOSIO_BASE}/actions/${encodeURIComponent(params.actionName)}/execute`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({
        connectedAccountId: params.connectedAccountId,
        entityId: params.userId,
        input: params.input,
      }),
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Composio action ${params.actionName} failed (${res.status}): ${body}`);
  }

  return (await res.json()) as Record<string, unknown>;
}
