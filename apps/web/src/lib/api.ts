import { useCallback, useEffect, useRef, useState } from "react";

export const SVC = {
  agent: "/svc/agent",
  firewall: "/svc/firewall",
  payments: "/svc/payments",
  post: "/svc/post",
  merchants: "/svc/merchants",
} as const;

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message); }
}

export async function api<T = any>(url: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(url, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) throw new ApiError(res.status, (data as any)?.error || res.statusText, data);
  return data as T;
}
const safeJson = (t: string) => { try { return JSON.parse(t); } catch { return t; } };

/** Polls an endpoint; keeps the last good value; exposes refresh(). */
export function usePoll<T>(url: string | null, ms = 2000, initial?: T) {
  const [data, setData] = useState<T | undefined>(initial);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    if (!url) return;
    try { const d = await api<T>(url); if (alive.current) { setData(d); setError(null); } }
    catch (e: any) { if (alive.current) setError(e.message); }
  }, [url]);
  useEffect(() => {
    alive.current = true;
    refresh();
    const t = setInterval(refresh, ms);
    return () => { alive.current = false; clearInterval(t); };
  }, [refresh, ms]);
  return { data, error, refresh };
}

/** Server-sent events → appended list (dedup by key). */
export function useEventStream<T>(url: string | null, key: (x: T) => string | number) {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    setItems([]);
    if (!url) return;
    const seen = new Set<string | number>();
    const es = new EventSource(url);
    es.onmessage = (m) => {
      const x = JSON.parse(m.data) as T;
      const k = key(x);
      if (seen.has(k)) return;
      seen.add(k);
      setItems((prev) => [...prev, x]);
    };
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return items;
}
