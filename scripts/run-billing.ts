/** Runs due billing once and exits. Use from cron when you would rather not call the HTTP endpoint. */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { SYSTEM } from "../src/server/auth";
import { closeDb } from "../src/server/db";
import { runNow } from "../src/server/services/billing-run";

async function main() {
  const r = await runNow({ actor: SYSTEM, requestId: randomUUID() });
  console.log(JSON.stringify(r));
  if (r.failures.length) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
