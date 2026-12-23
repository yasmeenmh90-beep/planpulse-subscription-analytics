"use client";
import { useEffect, useId, useRef, type ReactNode, type SelectHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import type { ApiError } from "@/lib/api";
import { sentence } from "@/lib/format";

export function PageHeader({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-ink-2">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, note, action, children, flush }: { title?: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card min-w-0">
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
          <div><h2 className="font-semibold">{title}</h2>{note && <p className="text-sm text-ink-2">{note}</p>}</div>
          {action}
        </div>
      )}
      <div className={flush ? "overflow-x-auto" : title ? "px-5 pb-5" : "p-5"}>{children}</div>
    </section>
  );
}

/** Two initials on a quiet tile. Decorative, because the name is always beside it. */
export function Avatar({ name, large }: { name: string; large?: boolean }) {
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-lg bg-accent-wash font-semibold text-accent-ink ${large ? "size-11 text-base" : "size-9 text-xs"}`}>{initials}</span>;
}

const TONES = { good: "bg-good-wash text-good", warn: "bg-warn-wash text-warn", bad: "bg-bad-wash text-bad", info: "bg-accent-wash text-accent-ink", quiet: "bg-plane text-ink-2" } as const;
export type Tone = keyof typeof TONES;
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
);
const STATUS: Record<string, [Tone, string]> = {
  active: ["good", "Active"], trialing: ["info", "In trial"], past_due: ["bad", "Past due"], canceled: ["quiet", "Canceled"], none: ["quiet", "No subscription"],
  paid: ["good", "Paid"], open: ["warn", "Open"], void: ["quiet", "Void"], uncollectible: ["bad", "Uncollectible"],
  succeeded: ["good", "Succeeded"], failed: ["bad", "Failed"],
};
export const Status = ({ value }: { value: string | null }) => {
  const [tone, label] = STATUS[value ?? "none"] ?? ["quiet", sentence(value ?? "")];
  return <Badge tone={tone}>{label}</Badge>;
};

export function ErrorNote({ error, retry }: { error: ApiError | null | undefined; retry?: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-bad-wash px-4 py-3 text-sm text-bad">
      <span>{error.message}{error.status >= 500 && error.requestId && <span className="block text-xs">Request ID {error.requestId}</span>}</span>
      {retry && <button className="btn" onClick={retry}>Try again</button>}
    </div>
  );
}

/** One place for the four states every panel can be in: failed, loading, empty, ready. */
export function Load<T>({ q, children, empty, rows = 4 }: { q: { data?: T; error?: ApiError; isLoading: boolean; mutate: () => unknown }; children: (d: T) => ReactNode; empty?: (d: T) => ReactNode | false; rows?: number }) {
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} retry={() => q.mutate()} /></div>;
  if (q.data === undefined) {
    return <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-5 animate-pulse rounded bg-line/70" />)}</div>;
  }
  const e = empty?.(q.data);
  if (e) return <div className="px-5 py-10 text-center text-ink-2">{e}</div>;
  return <div className={q.isLoading ? "opacity-60" : undefined}>{children(q.data)}</div>;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-ink-2">
      <span className="tabular-nums">{(page - 1) * pageSize + 1} to {Math.min(total, page * pageSize)} of {total.toLocaleString("en-US")}</span>
      <div className="flex gap-2">
        <button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

interface FieldBase { label: string; hint?: ReactNode; error?: string }
function Wrap({ label, hint, error, children }: FieldBase & { children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-d` : undefined })}
      {(error || hint) && <p id={`${id}-d`} className={`mt-1 text-xs ${error ? "text-bad" : "text-ink-2"}`}>{error ?? hint}</p>}
    </div>
  );
}
export const Input = ({ label, hint, error, ...p }: FieldBase & InputHTMLAttributes<HTMLInputElement>) => <Wrap {...{ label, hint, error }}>{(a) => <input className="input" {...p} {...a} />}</Wrap>;
export const Select = ({ label, hint, error, ...p }: FieldBase & SelectHTMLAttributes<HTMLSelectElement>) => <Wrap {...{ label, hint, error }}>{(a) => <select className="input" {...p} {...a} />}</Wrap>;
export const Textarea = ({ label, hint, error, ...p }: FieldBase & TextareaHTMLAttributes<HTMLTextAreaElement>) => <Wrap {...{ label, hint, error }}>{(a) => <textarea className="input" {...p} {...a} />}</Wrap>;

/** Native <dialog>: focus trapping, Escape and background inertness come from the browser. Mount it to open it. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-xl">
      <div className="p-6">
        <h2 id={id} className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
export function FormActions({ onCancel, busy, label, danger, disabled }: { onCancel: () => void; busy: boolean; label: string; danger?: boolean; disabled?: boolean }) {
  return (
    <div className="mt-6 flex justify-end gap-2">
      <button type="button" className="btn" onClick={onCancel}>Close</button>
      <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy || disabled}>{busy ? "Working…" : label}</button>
    </div>
  );
}
export const formValues = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
/** "19.99" -> 1999. Returns NaN for anything that is not a plain amount, which the API then rejects by field. */
export const toCents = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s) * 100) : NaN);
