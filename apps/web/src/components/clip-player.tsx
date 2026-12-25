import { useEffect, useState } from "react";

import { clipUrl } from "@/utils/rater";

/**
 * One shared HTMLAudioElement for the whole page. Creating a separate <audio> tag per card
 * made headless WebKit unresponsive when a page rendered several clips.
 */
let audio: HTMLAudioElement | null = null;
let currentSrc: string | null = null;
const subscribers = new Set<(src: string | null) => void>();

function notify(src: string | null) {
  currentSrc = src;
  for (const fn of subscribers) fn(src);
}

function togglePlayback(src: string) {
  if (typeof Audio === "undefined") return;
  if (!audio) {
    audio = new Audio();
    audio.preload = "none";
    audio.addEventListener("ended", () => notify(null));
  }
  if (currentSrc === src && !audio.paused) {
    audio.pause();
    notify(null);
    return;
  }
  audio.src = src;
  audio.currentTime = 0;
  void audio.play().catch(() => notify(null));
  notify(src);
}

export function ClipPlayer({
  clipPath,
  label = "Play",
  variant = "default",
}: {
  clipPath: string;
  label?: string;
  variant?: "default" | "card";
}) {
  const src = clipUrl(clipPath);
  const [active, setActive] = useState(currentSrc === src);

  useEffect(() => {
    const fn = (next: string | null) => setActive(next === src);
    subscribers.add(fn);
    fn(currentSrc);
    return () => {
      subscribers.delete(fn);
      if (currentSrc === src && audio && !audio.paused) {
        audio.pause();
        notify(null);
      }
    };
  }, [src]);

  const button = (
    <button
      type="button"
      onClick={() => togglePlayback(src)}
      aria-pressed={active}
      className={
        variant === "card"
          ? `w-full rounded-md border px-3 py-2 text-sm font-medium ${
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border hover:bg-muted"
            }`
          : `rounded-md border px-3 py-1 text-xs font-medium ${
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border hover:bg-muted"
            }`
      }
    >
      {active ? "■ Stop" : `▶ ${label}`}
    </button>
  );
  return button;
}
