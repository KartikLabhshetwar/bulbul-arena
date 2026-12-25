import { ENV } from "@/env";

const RATER_KEY = "bulbul-arena-rater-id";

/** Stable per-browser rater id so a rater votes once per prompt pair. */
export function getRaterId(): string {
  try {
    const existing = window.localStorage.getItem(RATER_KEY);
    if (existing) return existing;
    const created = `r-${crypto.randomUUID().slice(0, 8)}`;
    window.localStorage.setItem(RATER_KEY, created);
    return created;
  } catch {
    return `r-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function serverUrl(): string {
  return ENV.VITE_SERVER_URL.replace(/\/$/, "");
}

export function clipUrl(clipPath: string): string {
  return `${serverUrl()}${clipPath}`;
}
