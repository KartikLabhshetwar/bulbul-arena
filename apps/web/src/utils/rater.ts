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
  const raw = (ENV.VITE_SERVER_URL ?? "").trim().replace(/\/$/, "");
  if (!raw) return "";
  // When the web build points at localhost but is opened on a public host (single-origin
  // deployment or tunnel), talk to the same origin that served the page.
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    try {
      const parsed = new URL(raw);
      if (
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
        host !== "localhost" &&
        host !== "127.0.0.1"
      ) {
        return "";
      }
    } catch {
      // not an absolute URL — use as-is
    }
  }
  return raw;
}

export function clipUrl(clipPath: string): string {
  return `${serverUrl()}${clipPath}`;
}
