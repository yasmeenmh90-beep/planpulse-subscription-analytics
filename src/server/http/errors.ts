/** An expected failure that is safe to show to the caller. Anything else becomes a generic 500. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError(404, "not_found", `${what} was not found.`);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const invalid = (message: string, fields?: Record<string, string>) => new AppError(422, "validation_failed", message, fields);

/** Turn known unique-constraint violations into a clear 409 without a racy pre-check. */
const UNIQUE: Record<string, [code: string, message: string]> = {
  users_email_key: ["email_taken", "A team member with this email already exists."],
  customers_email_key: ["email_taken", "A customer with this email already exists."],
  plans_code_key: ["code_taken", "A plan with this code already exists."],
  subscriptions_one_live_per_customer: ["already_subscribed", "This customer already has a live subscription."],
};
export function fromDbError(err: unknown): AppError | null {
  // Drizzle wraps the driver error, so look through the cause chain.
  for (let e = err as { code?: string; constraint?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === "23505" && e.constraint && UNIQUE[e.constraint]) return new AppError(409, ...UNIQUE[e.constraint]!);
  }
  return null;
}
