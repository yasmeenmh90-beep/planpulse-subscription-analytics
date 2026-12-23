import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { route } from "@/server/http/route";
import { AppError } from "@/server/http/errors";

export const GET = route({ access: "public" }, async () => {
  try {
    await getDb().execute(sql`select 1`);
  } catch {
    throw new AppError(503, "database_unavailable", "The database is not reachable.");
  }
  return { status: "ok" };
});
