import { afterAll } from "vitest";
import { applyTestEnv } from "./env";
applyTestEnv();
afterAll(async () => (await import("@/server/db")).closeDb());
