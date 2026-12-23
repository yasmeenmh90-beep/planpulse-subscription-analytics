import { migrate } from "drizzle-orm/node-postgres/migrator";
import { applyTestEnv } from "./env";

export default async function setup() {
  applyTestEnv();
  const { getDb, closeDb } = await import("../../src/server/db");
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  await closeDb();
}
