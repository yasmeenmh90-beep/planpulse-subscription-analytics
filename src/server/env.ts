import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const schema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgres:// connection string"),
  APP_ORIGIN: z.url().default("http://localhost:3000"),
  COOKIE_SECURE: bool.default(process.env.NODE_ENV === "production"),
  BILLING_TEST_CLOCK: bool.default(false),
  CRON_SECRET: z.string().min(16, "must be at least 16 characters").optional(),
  SHOW_DEMO_LOGINS: bool.default(false),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

/** Read lazily so `next build` does not need a database URL. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return (cached = parsed.data);
}
