import { and, cosineDistance, desc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { contextMemories } from "@/db/schema";

export async function fetchPersonalContext(params: {
  userId: string;
  queryEmbedding: number[];
  limit?: number;
  minSimilarity?: number;
}) {
  const { userId, queryEmbedding, limit = 8, minSimilarity = 0.65 } = params;
  const db = getDb();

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
