"use client";
import { FormActions, formValues, ErrorNote, Input, Modal, Select, Textarea } from "./ui";
import { useAction } from "@/lib/api";
import type { Customer } from "@/lib/types";

export const CARD_LABEL = { ok: "Card that always works", insufficient_funds: "Fails once, then works", declined: "Always declined", expired: "Expired card" } as const;

export function CustomerForm({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved?: (c: Customer) => void }) {
  const { run, busy, error } = useAction();
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    const out = await run<Customer>(customer ? `/customers/${customer.id}` : "/customers", v, customer ? "PATCH" : "POST");
    if (out) { onSaved?.(out); onClose(); }
  };
  const f = error?.fields ?? {};
  return (
    <Modal title={customer ? "Edit customer" : "Add customer"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Company name" name="name" defaultValue={customer?.name} error={f.name} autoFocus />
        <Input label="Billing email" name="email" type="email" defaultValue={customer?.email} error={f.email} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Country code" name="country" maxLength={2} placeholder="US" defaultValue={customer?.country} error={f.country} />
          <Select label="Simulated card" name="card" defaultValue={customer?.card ?? "ok"} hint="No real payment is ever taken" error={f.card}>
            {Object.entries(CARD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        <Textarea label="Notes" name="notes" rows={3} defaultValue={customer?.notes} error={f.notes} />
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} label={customer ? "Save changes" : "Add customer"} />
      </form>
    </Modal>
  );
}
