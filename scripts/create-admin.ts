/** First-run bootstrap for a real deployment: ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npm run admin:create */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { userCreate } from "../src/lib/schemas";
import { SYSTEM } from "../src/server/auth";
import { closeDb } from "../src/server/db";
import { createUser } from "../src/server/services/users";

async function main() {
  const input = userCreate.parse({ email: process.env.ADMIN_EMAIL, name: process.env.ADMIN_NAME, password: process.env.ADMIN_PASSWORD, role: "admin" });
  const u = await createUser({ actor: SYSTEM, requestId: randomUUID() }, input);
  console.log(`Created admin ${u.email}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(closeDb);
