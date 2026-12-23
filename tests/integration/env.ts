import "dotenv/config";
/** Refuses to touch anything that is not clearly a test database, because tests wipe it. */
export function applyTestEnv() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/test/.test(new URL(url).pathname)) throw new Error("Set TEST_DATABASE_URL to a database whose name contains 'test'.");
  process.env.DATABASE_URL = url;
  process.env.BILLING_TEST_CLOCK = "true";
  process.env.CRON_SECRET = "test-cron-secret-123456";
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.COOKIE_SECURE = "false";
}
