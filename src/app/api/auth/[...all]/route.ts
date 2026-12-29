import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";

function missingConfigResponse() {
  return Response.json(
    {
      error:
        "DATABASE_URL or BETTER_AUTH_SECRET is not configured yet. Copy .env.example to .env.local, start Docker Postgres (`npm run db:up`), and set BETTER_AUTH_SECRET.",
    },
    { status: 503 },
  );
}

export async function GET(req: Request) {
  if (!isDatabaseConfigured() || !process.env.BETTER_AUTH_SECRET) {
    return missingConfigResponse();
  }
  return toNextJsHandler(getAuth()).GET(req);
}

export async function POST(req: Request) {
  if (!isDatabaseConfigured() || !process.env.BETTER_AUTH_SECRET) {
    return missingConfigResponse();
  }
  return toNextJsHandler(getAuth()).POST(req);
}
