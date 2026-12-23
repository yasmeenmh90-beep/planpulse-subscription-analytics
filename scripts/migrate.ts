import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/server/db";

async function main() {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("Migrations are up to date.");
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
