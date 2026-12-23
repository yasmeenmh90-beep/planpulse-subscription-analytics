import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { can, type Permission } from "@/lib/permissions";
import { getSessionUser, secretMatches, SYSTEM, type Actor, type SessionUser } from "../auth";
import type { Ctx } from "../audit";
import { env } from "../env";
import { AppError, fromDbError, invalid, notFound } from "./errors";
import { uuidParam } from "@/lib/schemas";

export const SESSION_COOKIE = "pp_session";
const MAX_BODY_BYTES = 64 * 1024;

interface Options<B extends z.ZodType, Q extends z.ZodType> {
  /** "public" skips sign-in, "signed-in" accepts any role, otherwise the named permission is required. */
  access: Permission | "public" | "signed-in";
  /** Also accept `Authorization: Bearer <CRON_SECRET>` and act as the system user. */
  allowCron?: boolean;
  body?: B;
  query?: Q;
  status?: number;
}
interface Args<B, Q> { req: Request; ctx: Ctx; user: SessionUser; body: B; query: Q; params: Record<string, string> }
type NextCtx = { params: Promise<Record<string, string>> };

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
}

/**
 * Wraps every API handler with the same pipeline:
 * request id -> origin check -> authentication -> authorisation -> validation -> handler -> error mapping -> log line.
 */
export function route<B extends z.ZodType = z.ZodUndefined, Q extends z.ZodType = z.ZodUndefined>(
  opts: Options<B, Q>,
  handler: (a: Args<z.output<B>, z.output<Q>>) => Promise<unknown>,
) {
  return async (req: Request, next: NextCtx = { params: Promise.resolve({}) }): Promise<Response> => {
    const requestId = randomUUID();
    const started = performance.now();
    let actor: Actor | null = null;
    let res: Response;
    try {
      const isCron = !!opts.allowCron && cronAuthorised(req);
      if (!isCron) assertSameOrigin(req);
      const user = isCron ? null : await getSessionUser(readCookie(req, SESSION_COOKIE));
      actor = isCron ? SYSTEM : user;
      if (opts.access !== "public" && !isCron) {
        if (!user) throw new AppError(401, "unauthenticated", "Sign in to continue.");
        if (opts.access !== "signed-in" && !can(user.role, opts.access)) {
          throw new AppError(403, "forbidden", "Your role does not allow this action.");
        }
      }
      // Next resolves params to undefined, not {}, for routes without a dynamic segment.
      const params = (await next.params) ?? {};
      if (params.id !== undefined && !uuidParam.safeParse(params.id).success) throw notFound("The requested record");
      const query = opts.query ? parse(opts.query, Object.fromEntries(new URL(req.url).searchParams), "query") : undefined;
      const body = opts.body ? parse(opts.body, await readJson(req), "body") : undefined;
      const ctx: Ctx = { actor: actor ?? { id: null, email: "anonymous", name: "", role: "system" }, requestId };
      const out = await handler({ req, ctx, user: user as SessionUser, body: body as z.output<B>, query: query as z.output<Q>, params });
      res = out instanceof Response ? out : out === undefined ? new Response(null, { status: 204 }) : Response.json(out, { status: opts.status ?? 200 });
    } catch (err) {
      const known = err instanceof AppError ? err : fromDbError(err);
      if (!known) console.error(JSON.stringify({ level: "error", requestId, msg: "unhandled error", err: String(err), stack: (err as Error)?.stack, cause: String((err as Error)?.cause ?? "") }));
      const e = known ?? new AppError(500, "internal_error", "Something went wrong on our side. Quote the request ID if you report this.");
      res = Response.json({ error: { code: e.code, message: e.message, fields: e.fields, requestId } }, { status: e.status });
    }
    res.headers.set("X-Request-Id", requestId);
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "no-store");
    if (process.env.NODE_ENV !== "test") {
      console.log(JSON.stringify({ level: "info", requestId, method: req.method, path: new URL(req.url).pathname, status: res.status, ms: Math.round(performance.now() - started), userId: actor?.id ?? null }));
    }
    return res;
  };
}

function cronAuthorised(req: Request) {
  const header = req.headers.get("authorization");
  if (!header) return false;
  const secret = env().CRON_SECRET;
  if (secret && header.startsWith("Bearer ") && secretMatches(header.slice(7), secret)) return true;
  throw new AppError(401, "invalid_cron_secret", "The scheduler secret is missing or wrong.");
}

/** CSRF defence in addition to SameSite=Lax: a browser always sends Origin on cross-site writes. */
function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (origin && origin !== env().APP_ORIGIN) {
    throw new AppError(403, "bad_origin", "This request came from another site.");
  }
}

async function readJson(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new AppError(413, "body_too_large", "The request body is too large.");
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw new AppError(413, "body_too_large", "The request body is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "invalid_json", "The request body is not valid JSON.");
  }
}

function parse(schema: z.ZodType, value: unknown, where: string) {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) {
    const keys = i.code === "unrecognized_keys" ? i.keys : [i.path.join(".") || where];
    for (const k of keys) fields[k] ??= i.code === "unrecognized_keys" ? "This field is not accepted here" : i.message;
  }
  throw invalid("Check the highlighted fields and try again.", fields);
}
