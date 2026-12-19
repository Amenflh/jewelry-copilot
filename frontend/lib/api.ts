"use client";
import { useEffect, useState } from "react";

/** API base. Default is same-origin `/api/v1`, which Next proxies to the backend (see next.config.ts, BACKEND_URL).
 *  NEXT_PUBLIC_API_URL still overrides it (Docker build, E2E). */
function apiBase(): string { return process.env.NEXT_PUBLIC_API_URL || "/api/v1"; }

export function apiKey(): string {
  return typeof window === "undefined" ? "" : window.localStorage.getItem("jic_api_key") ?? "";
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type Params = Record<string, string | number | boolean | null | undefined>;

export function qs(params: Params = {}): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}

export async function call<T>(path: string, params?: Params, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}${qs(params)}`, { ...init, headers: { "Content-Type": "application/json", ...(apiKey() ? { "X-API-Key": apiKey() } : {}), ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError(0, "network");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try { const b = await res.json(); detail = typeof b.detail === "string" ? b.detail : JSON.stringify(b.detail); } catch { /* ignore */ }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

/** Stale-while-revalidate cache: navigating back to a page paints its last data instantly while a fresh copy loads. */
const CACHE = new Map<string, { at: number; data: unknown }>();
const FRESH_MS = 20_000;

const INFLIGHT = new Set<string>();
/** Warm the cache for a page before the user gets there (called on nav hover/focus): the page then paints instantly. */
export function prefetchApi(path: string, params?: Params) {
  const key = path + qs(params);
  const hit = CACHE.get(key);
  if (INFLIGHT.has(key) || (hit && Date.now() - hit.at < FRESH_MS)) return;
  INFLIGHT.add(key);
  call<unknown>(path, params).then((d) => CACHE.set(key, { at: Date.now(), data: d })).catch(() => { /* a failed warm-up is harmless */ }).finally(() => INFLIGHT.delete(key));
}

export function useApi<T>(path: string | null, params?: Params, reload = 0) {
  const key = path ? path + qs(params) : "";
  const hit = key ? (CACHE.get(key) as { at: number; data: T } | undefined) : undefined;
  const [data, setData] = useState<T | null>(hit?.data ?? null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!path) { setData(null); return; }
    let live = true;
    const cached = CACHE.get(key) as { at: number; data: T } | undefined;
    setData(cached ? cached.data : null);
    setError(null);
    if (cached && Date.now() - cached.at < FRESH_MS && reload === 0) return;
    setLoading(!cached);
    call<T>(path, params).then((d) => { CACHE.set(key, { at: Date.now(), data: d }); if (live) setData(d); }).catch((e) => live && setError(e)).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);
  return { data, error, loading };
}
