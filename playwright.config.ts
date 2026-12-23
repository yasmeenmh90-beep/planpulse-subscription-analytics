import "dotenv/config";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
const base = new URL(process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://planpulse:planpulse@localhost:5432/planpulse");
// The suite reseeds its database, so it always uses one of its own.
if (!process.env.E2E_DATABASE_URL) base.pathname = "/planpulse_e2e";
if (!/e2e/.test(base.pathname)) throw new Error("E2E_DATABASE_URL must name a database containing 'e2e', because the suite erases it.");

export const SEED_PASSWORD = "e2e-password-123";
export default defineConfig({
  testDir: "tests/e2e",
  // Tests share one seeded database and one billing clock, so they run in order.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1280, height: 860 }, screenshot: "only-on-failure" },
  webServer: {
    command: `npm run db:migrate && npm run db:seed -- --reset && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`, timeout: 90_000, reuseExistingServer: false,
    env: { DATABASE_URL: base.toString(), APP_ORIGIN: `http://localhost:${PORT}`, COOKIE_SECURE: "false", BILLING_TEST_CLOCK: "true", SHOW_DEMO_LOGINS: "true", SEED_PASSWORD, SEED_CUSTOMERS: "60" },
  },
});
