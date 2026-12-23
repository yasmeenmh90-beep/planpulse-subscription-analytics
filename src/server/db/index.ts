import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Accepts either the pool or an open transaction. */
export type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// Kept on globalThis so hot reload in development does not leak pools.
const g = globalThis as unknown as { __planpulse?: { pool: Pool; db: Db } };

export function getDb(): Db {
  if (!g.__planpulse) {
    const pool = new Pool({ connectionString: env().DATABASE_URL, max: env().DB_POOL_MAX });
    pool.on("error", (err) => console.error(JSON.stringify({ level: "error", msg: "idle db client error", err: err.message })));
    g.__planpulse = { pool, db: drizzle(pool, { schema }) };
  }
  return g.__planpulse.db;
}

export async function closeDb() {
  await g.__planpulse?.pool.end();
  g.__planpulse = undefined;
}

export { schema };
