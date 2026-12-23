import "dotenv/config";
import { randomUUID } from "node:crypto";
import { count } from "drizzle-orm";
import { audit } from "../src/server/audit";
import { SYSTEM } from "../src/server/auth";
import { closeDb, getDb, schema } from "../src/server/db";
import { integrity } from "../src/server/services/analytics";
import { DEMO_USERS, seedHistory, seedUsers, wipe } from "./seed-data";

async function main() {
  const password = process.env.SEED_PASSWORD ?? "";
  if (password.length < 10) throw new Error("Set SEED_PASSWORD to at least 10 characters.");
  const [existing] = await getDb().select({ n: count() }).from(schema.users);
  if (existing!.n > 0) {
    if (!process.argv.includes("--reset")) throw new Error("This database already has data. To erase ALL of it and start again: npm run db:seed -- --reset");
    await wipe();
  }
  const started = Date.now();
  await seedUsers(password);
  await seedHistory({ customers: Number(process.env.SEED_CUSTOMERS ?? 140), days: 425, now: new Date() });
  await audit(getDb(), { actor: SYSTEM, requestId: randomUUID() }, { action: "demo.seeded", entityType: "system", summary: "Loaded demo data through the billing engine" });
  const check = await integrity();
  console.log(`Seeded in ${((Date.now() - started) / 1000).toFixed(1)}s. Integrity checks: ${check.ok ? "all passed" : JSON.stringify(check.checks)}`);
  console.log(`Sign in with any of: ${DEMO_USERS.map((u) => u.email).join(", ")} and the password from SEED_PASSWORD.`);
  if (!check.ok) process.exitCode = 1;
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e, (e as Error).cause ?? ""); process.exitCode = 1; }).finally(closeDb);
