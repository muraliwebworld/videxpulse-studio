import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { resolveAiConfig } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let dbStatus: "ok" | "unconfigured" | "error" = "unconfigured";

  if (isDatabaseConfigured()) {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1`);
      dbStatus = "ok";
    } catch {
      dbStatus = "error";
    }
  }

  const aiCfg = resolveAiConfig();
  const healthy = dbStatus !== "error";

  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - started,
      database: dbStatus,
      aiProvider: aiCfg ? `${aiCfg.provider} (${aiCfg.model})` : "unconfigured",
    },
    { status: healthy ? 200 : 503 },
  );
}
