import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import type { userCreate, userPatch } from "@/lib/schemas";
import { hashPassword, revokeSessions } from "../auth";
import { audit, type Ctx } from "../audit";
import { getDb, schema } from "../db";
import { conflict, notFound } from "../http/errors";

const { users } = schema;
const safe = { id: users.id, email: users.email, name: users.name, role: users.role, active: users.active, createdAt: users.createdAt };

export const listUsers = () => getDb().select(safe).from(users).orderBy(sql`${users.active} desc`, asc(users.name));

export async function createUser(ctx: Ctx, { password, ...input }: z.output<typeof userCreate>) {
  const passwordHash = await hashPassword(password);
  return getDb().transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ ...input, passwordHash }).returning(safe);
    await audit(tx, ctx, { action: "user.created", entityType: "user", entityId: u!.id, summary: `Added ${u!.name} as ${u!.role}`, after: u });
    return u!;
  });
}

export async function updateUser(ctx: Ctx, id: string, { password, ...patch }: z.output<typeof userPatch>) {
  const passwordHash = password ? await hashPassword(password) : undefined;
  return getDb().transaction(async (tx) => {
    // Serialises admin changes so two admins cannot demote each other at the same moment.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('planpulse:admins'))`);
    const [before] = await tx.select(safe).from(users).where(eq(users.id, id));
    if (!before) throw notFound("Team member");
    const losesAdmin = before.role === "admin" && before.active && ((patch.role && patch.role !== "admin") || patch.active === false);
    if (losesAdmin) {
      if (ctx.actor.id === id) throw conflict("self_demotion", "Ask another admin to change your own access.");
      const [others] = await tx.select({ n: count() }).from(users).where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, id)));
      if (others!.n === 0) throw conflict("last_admin", "At least one active admin is required.");
    }
    const [after] = await tx.update(users).set({ ...patch, ...(passwordHash ? { passwordHash } : {}) }).where(eq(users.id, id)).returning(safe);
    // Access changes take effect at once rather than when the old session expires.
    if (passwordHash || patch.active === false || (patch.role && patch.role !== before.role)) await revokeSessions(tx, id);
    await audit(tx, ctx, {
      action: "user.updated", entityType: "user", entityId: id,
      summary: `Updated ${after!.name}${passwordHash ? " and reset the password" : ""}`, before, after: { ...after, ...(passwordHash ? { passwordReset: true } : {}) },
    });
    return after!;
  });
}
