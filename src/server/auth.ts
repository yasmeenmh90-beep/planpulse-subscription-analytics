import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { and, count, eq, gt, lt } from "drizzle-orm";
import type { Role } from "@/lib/permissions";
import { getDb, schema, type Tx } from "./db";
import { AppError } from "./http/errors";

const N = 2 ** 15, R = 8, P = 1, KEYLEN = 32;
const SESSION_HOURS = 12;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MIN = 15;

export interface Actor { id: string | null; email: string; name: string; role: Role | "system" }
export interface SessionUser extends Actor { id: string; role: Role }
export const SYSTEM: Actor = { id: null, email: "system", name: "Billing scheduler", role: "system" };

const scrypt = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) =>
    scryptCb(pw, salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await scrypt(pw, salt)).toString("base64")}`;
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [, salt, key] = stored.split("$");
  if (!salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  return timingSafeEqual(await scrypt(pw, Buffer.from(salt, "base64")), expected);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
let dummyHash: Promise<string> | undefined;

/** Same error and similar timing for an unknown email, a wrong password and a deactivated user. */
export async function login(email: string, password: string): Promise<{ token: string; expiresAt: Date; user: SessionUser }> {
  const db = getDb();
  const { users, sessions, loginAttempts } = schema;
  const since = new Date(Date.now() - FAILURE_WINDOW_MIN * 60_000);
  const [recent] = await db.select({ n: count() }).from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), gt(loginAttempts.at, since)));
  if (recent!.n >= MAX_FAILURES) {
    throw new AppError(429, "too_many_attempts", `Too many failed sign-ins. Try again in ${FAILURE_WINDOW_MIN} minutes.`);
  }
  const [user] = await db.select().from(users).where(eq(users.email, email));
  dummyHash ??= hashPassword("not-a-real-password");
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok || !user.active) {
    await db.insert(loginAttempts).values({ email });
    throw new AppError(401, "invalid_credentials", "Email or password is incorrect.");
  }
  await db.delete(loginAttempts).where(eq(loginAttempts.email, email));
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId: user.id, expiresAt });
  return { token, expiresAt, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
}

export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const { users, sessions } = schema;
  const [row] = await getDb()
    .select({ id: users.id, email: users.email, name: users.name, role: users.role })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
  return row ?? null;
}

export async function logout(token: string) {
  await getDb().delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
}
export async function revokeSessions(tx: Tx, userId: string) {
  await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

export function secretMatches(given: string, expected: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(sha256(expected)));
}
