"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { appConnections } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import {
  SUPPORTED_PROVIDERS,
  initiateComposioConnection,
  isComposioConfigured,
} from "@/lib/composio";

export async function listConnections() {
  if (!isDatabaseConfigured()) return [];
  const userId = await requireUserId();
  const db = getDb();

  return db
    .select()
    .from(appConnections)
    .where(eq(appConnections.userId, userId));
}

export async function connectApp(providerId: string): Promise<
  | { ok: true; mode: "oauth"; redirectUrl: string }
  | { ok: true; mode: "demo"; message: string }
  | { ok: false; error: string }
> {
  try {
    const userId = await requireUserId();
    const provider = SUPPORTED_PROVIDERS.find((p) => p.id === providerId);
    if (!provider) {
      return { ok: false, error: "Unsupported provider." };
    }

    const db = getDb();
    const appBase = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    if (!isComposioConfigured()) {
      // Save a clear placeholder connection record so users can test UX before adding COMPOSIO_API_KEY
      const connectionId = `demo-${provider.id}-${userId.slice(0, 8)}`;
      await db
        .insert(appConnections)
        .values({
          userId,
          provider: provider.id,
          composioConnectionId: connectionId,
          accountLabel: "Demo (add COMPOSIO_API_KEY for live OAuth)",
          status: "connected",
        })
        .onConflictDoNothing();

      revalidatePath("/connections");
      return {
        ok: true,
        mode: "demo",
        message: `${provider.name} linked in demo mode. Set COMPOSIO_API_KEY for live OAuth.`,
      };
    }

    const initiated = await initiateComposioConnection({
      userId,
      provider,
      redirectUrl: `${appBase}/connections?connected=${provider.id}`,
    });

    await db
      .insert(appConnections)
      .values({
        userId,
        provider: provider.id,
        composioConnectionId: initiated.connectionId,
        status: "connected",
      })
      .onConflictDoNothing();

    revalidatePath("/connections");
    return {
      ok: true,
      mode: "oauth",
      redirectUrl: initiated.redirectUrl ?? `${appBase}/connections`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to connect app.",
    };
  }
}

export async function disconnectApp(connectionId: string) {
  const userId = await requireUserId();
  const db = getDb();

  await db
    .delete(appConnections)
    .where(
      and(eq(appConnections.id, connectionId), eq(appConnections.userId, userId)),
    );

  revalidatePath("/connections");
}
