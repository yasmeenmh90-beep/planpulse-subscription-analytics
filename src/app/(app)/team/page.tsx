"use client";
import { useState } from "react";
import { useCan, useMe } from "@/components/session";
import { Avatar, Badge, ErrorNote, FormActions, formValues, Input, Load, Modal, PageHeader, Select } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { date } from "@/lib/format";
import { ROLE_LABEL, ROLE_SUMMARY, ROLES, type Role } from "@/lib/permissions";
import type { TeamUser } from "@/lib/types";

export default function TeamPage() {
  const allowed = useCan()("users:manage");
  const me = useMe();
  const q = useApi<{ items: TeamUser[] }>(allowed ? "/users" : null);
  const [edit, setEdit] = useState<TeamUser | "new" | null>(null);
  if (!allowed) return <PageHeader title="Team" sub="Only admins can manage team members." />;
  return (
    <>
      <PageHeader title="Team" sub="Who can sign in and what they can do"><button className="btn btn-primary" onClick={() => setEdit("new")}>Add team member</button></PageHeader>
      <div className="card overflow-hidden"><Load q={q}>{(d) => (
        <div className="overflow-x-auto"><table className="table"><thead><tr><th>Name</th><th>Role</th><th>Access</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{d.items.map((u) => <tr key={u.id}><td><span className="flex items-center gap-3"><Avatar name={u.name} /><span><span className="font-medium">{u.name}{u.id === me.id && " (you)"}</span><span className="block text-ink-2">{u.email}</span></span></span></td><td>{ROLE_LABEL[u.role]}<span className="block text-ink-2">{ROLE_SUMMARY[u.role]}</span></td><td><Badge tone={u.active ? "good" : "quiet"}>{u.active ? "Can sign in" : "Deactivated"}</Badge></td><td className="whitespace-nowrap">{date(u.createdAt)}</td><td className="text-right"><button className="link" onClick={() => setEdit(u)}>Edit<span className="sr-only"> {u.name}</span></button></td></tr>)}</tbody></table></div>)}</Load></div>
      {edit && <UserForm user={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function UserForm({ user, onClose }: { user?: TeamUser; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const [role, setRole] = useState<Role>(user?.role ?? "support");
  const f = error?.fields ?? {};
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    const body = user ? { name: v.name, role, active: v.active === "true", ...(v.password ? { password: v.password } : {}) } : { name: v.name, email: v.email, role, password: v.password };
    if (await run(user ? `/users/${user.id}` : "/users", body, user ? "PATCH" : "POST")) onClose();
  };
  return (
    <Modal title={user ? `Edit ${user.name}` : "Add team member"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Name" name="name" defaultValue={user?.name} error={f.name} autoFocus />
        {!user && <Input label="Email" name="email" type="email" error={f.email} />}
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)} hint={ROLE_SUMMARY[role]}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
        {user && <Select label="Access" name="active" defaultValue={String(user.active)}><option value="true">Can sign in</option><option value="false">Deactivated</option></Select>}
        <Input label={user ? "New password" : "Password"} name="password" type="password" autoComplete="new-password" hint={user ? "Leave empty to keep the current one. A change signs them out." : "At least 10 characters"} error={f.password} />
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} label={user ? "Save changes" : "Add team member"} />
      </form>
    </Modal>
  );
}
