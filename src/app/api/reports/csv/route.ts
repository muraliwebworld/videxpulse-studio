import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { extractedRecords } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { formatRecordsCsv } from "@/lib/tools/productivity";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(extractedRecords)
    .where(eq(extractedRecords.userId, session.user.id))
    .orderBy(desc(extractedRecords.createdAt));

  const csv = formatRecordsCsv(rows);
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="videxpulse-bills-${stamp}.csv"`,
    },
  });
}
