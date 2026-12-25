import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { languageLabel } from "@/utils/format";
import { ClipPlayer } from "@/components/clip-player";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/bugs")({
  component: BugsComponent,
});

function BugsComponent() {
  const bugs = useQuery(trpc.arena.bugs.queryOptions());

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
        Reproducible bug cards for the Sarvam team
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Bug cards</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Every card is machine-generated from a failing run: the exact prompt, Saaras transcript, Saaras{" "}
        <code>verbatim</code> cross-check (keeps numbers as words, so we can tell TTS misreads from STT
        formatting bugs), a 105B-written explanation and a suggested fix. Cards disappear automatically when a
        re-grade no longer flags the run.
      </p>

      <div className="mt-6 space-y-4">
        {bugs.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading bug cards…</p>
        ) : bugs.isError ? (
          <p className="text-sm text-destructive">Failed to load bug cards.</p>
        ) : (bugs.data ?? []).length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
            No open bug cards — every run passed the current flag thresholds.
          </div>
        ) : (
          (bugs.data ?? []).map((b) => (
            <article key={b.bugId} className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    b.severity === "P0"
                      ? "bg-destructive/15 text-destructive"
                      : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {b.severity}
                </span>
                <span className="font-mono text-xs text-muted-foreground">{b.bugId}</span>
                {b.category ? <span className="rounded bg-muted px-2 py-0.5 text-xs">{b.category}</span> : null}
                {b.language ? (
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">{languageLabel(b.language)}</span>
                ) : null}
                {b.status ? <span className="text-xs text-muted-foreground">status: {b.status}</span> : null}
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight">{b.title}</h2>
              {b.promptText ? (
                <div className="mt-3">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Prompt</div>
                  <p className="mt-1 whitespace-pre-wrap rounded bg-muted/50 p-3 text-sm">{b.promptText}</p>
                </div>
              ) : null}
              <div className="mt-3">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Transcript + verification
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{b.actual}</p>
              </div>
              {b.suggestedFix ? (
                <div className="mt-3">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Suggested fix (Sarvam 105B)
                  </div>
                  <p className="mt-1 text-sm">{b.suggestedFix}</p>
                </div>
              ) : null}
              {b.clipPath ? (
                <div className="mt-3"><ClipPlayer clipPath={b.clipPath} label="Play failing clip" /></div>
              ) : null}
            </article>
          ))
        )}
      </div>
    </main>
  );
}
