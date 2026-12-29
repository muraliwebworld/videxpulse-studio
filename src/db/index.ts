import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

type AppDatabase = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __videxpulsePool?: Pool;
  __videxpulseDb?: AppDatabase;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getDb(): AppDatabase {
  if (globalForDb.__videxpulseDb) return globalForDb.__videxpulseDb;

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local and run `npm run db:up`.",
    );
  }

  const pool = globalForDb.__videxpulsePool ?? new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__videxpulsePool = pool;
    globalForDb.__videxpulseDb = db;
  }

  return db;
}
