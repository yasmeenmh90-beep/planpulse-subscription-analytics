"use client";
import { useCallback, useState } from "react";
import useSWR, { useSWRConfig, type SWRConfiguration } from "swr";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}, readonly requestId?: string) { super(message); }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "network", "Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    // A full page load on purpose: it drops every cached response from the previous session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (res.status === 401 && !path.startsWith("/auth/")) window.location.assign("/login");
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? "unknown", e?.message ?? "Something went wrong. Try again.", e?.fields, e?.requestId);
  }
  return json as T;
}

export function useApi<T>(path: string | null, options?: SWRConfiguration<T, ApiError>) {
  return useSWR<T, ApiError>(path, (p: string) => api<T>(p), { keepPreviousData: true, shouldRetryOnError: false, revalidateOnFocus: false, ...options });
}

const DONE: [method: string, path: RegExp, message: string][] = [
  ["POST", /^\/customers$/, "Customer added"], ["PATCH", /^\/customers\//, "Customer updated"],
  ["POST", /^\/plans$/, "Plan added"], ["PATCH", /^\/plans\//, "Plan updated"],
  ["POST", /^\/users$/, "Team member added"], ["PATCH", /^\/users\//, "Team member updated"],
  ["POST", /^\/subscriptions$/, "Subscription started"], ["POST", /\/change$/, "Plan or seats changed"],
  ["POST", /\/resume$/, "Subscription kept"], ["POST", /^\/usage$/, "Usage recorded"], ["POST", /\/void$/, "Invoice voided"],
];
/** The app shell listens for this and shows the message briefly. Retries and billing runs report their own outcome. */
export const TOAST = "planpulse:toast";

/** Runs a write, tracks its state, then refreshes every loaded query so no panel shows stale figures. */
export function useAction() {
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const run = useCallback(async <T,>(path: string, body?: unknown, method = "POST"): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const out = await api<T>(path, { method, body });
      await mutate(() => true);
      const done = DONE.find(([m, p]) => m === method && p.test(path));
      if (done) window.dispatchEvent(new CustomEvent(TOAST, { detail: done[2] }));
      return (out ?? ({} as T));
    } catch (e) {
      setError(e as ApiError);
      return null;
    } finally {
      setBusy(false);
    }
  }, [mutate]);
  return { run, busy, error, reset: useCallback(() => setError(null), []) };
}

export const qs = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
  return s ? `?${s}` : "";
};
