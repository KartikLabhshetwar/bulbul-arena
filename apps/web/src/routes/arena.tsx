import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { ClipPlayer } from "@/components/clip-player";
import { getRaterId } from "@/utils/rater";
import { fmtInt, languageLabel, modelShort } from "@/utils/format";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/arena")({
  component: ArenaComponent,
});

const REASONS = [
  "Pronunciation",
  "Naturalness",
  "Emotion / tone",
  "Accent / script",
  "Wrong word / number",
  "Audio artifacts",
] as const;

type Winner = "a" | "b" | "tie";
type Reveal = { a: string; b: string; winnerModel: string | null };

function ArenaComponent() {
  const queryClient = useQueryClient();
  const [raterId, setRaterId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [reasons, setReasons] = useState<string[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  useEffect(() => {
    setRaterId(getRaterId());
  }, []);

  const nextQuery = useQuery({
    ...trpc.arena.nextPrompts.queryOptions({ raterId: raterId ?? "init" }),
    enabled: Boolean(raterId),
  });

  useEffect(() => {
    if (order === null && nextQuery.data) {
      setOrder(nextQuery.data.map((p) => p.promptId));
    }
  }, [nextQuery.data, order]);

  const promptId = order && order.length > 0 ? order[Math.min(index, order.length - 1)] : null;
  const pairQuery = useQuery({
    ...trpc.arena.pair.queryOptions({ promptId: promptId ?? "", raterId: raterId ?? "" }),
    enabled: Boolean(raterId && promptId),
  });
  const board = useQuery(trpc.arena.leaderboard.queryOptions());
  const pair = pairQuery.data;

  const vote = useMutation(
    trpc.arena.vote.mutationOptions({
      onSuccess: (res) => {
        setReveal(res.reveal);
        setReasons([]);
        void queryClient.invalidateQueries({ queryKey: trpc.arena.leaderboard.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.arena.nextPrompts.queryKey() });
      },
    }),
  );

  const progress = useMemo(() => {
    if (!nextQuery.data) return null;
    const total = nextQuery.data.length;
    const voted = nextQuery.data.filter((p) => p.voted).length;
    return { total, voted };
  }, [nextQuery.data]);

  function submit(winner: Winner) {
    if (!pair || !raterId) return;
    vote.mutate({
      promptId: pair.promptId,
      raterId,
      runA: pair.a.runId,
      runB: pair.b.runId,
      winner,
      reasonTags: reasons,
    });
  }

  function next() {
    setReveal(null);
    setReasons([]);
    setIndex((i) => (order && order.length > 0 ? (i + 1) % order.length : 0));
  }

  function toggleReason(reason: string) {
    setReasons((r) => (r.includes(reason) ? r.filter((x) => x !== reason) : [...r, reason]));
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
        Blind A/B · equal loudness-normalised clips
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Which voice sounds better?</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Two clips of the same sentence — one from Bulbul v4 Pro, one from Bulbul v4 Flash, order shuffled per
        rater. Vote blind; both models are revealed after your vote. Every vote feeds the Elo board with bootstrap
        confidence intervals.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_280px]">
        <section>
          {pairQuery.isLoading || !raterId ? (
            <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
              Loading pair…
            </div>
          ) : pairQuery.isError ? (
            <div className="rounded-lg border border-destructive/40 bg-card p-6 text-sm text-destructive">
              Could not load a pair. Make sure the API is reachable and clips exist.
            </div>
          ) : pair ? (
            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded bg-muted px-2 py-0.5 font-mono">{pair.promptId}</span>
                <span className="rounded bg-muted px-2 py-0.5">{pair.category}</span>
                <span className="rounded bg-muted px-2 py-0.5">{languageLabel(pair.language)}</span>
                {pair.voted ? (
                  <span className="rounded bg-muted px-2 py-0.5">already voted — vote again to change</span>
                ) : null}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed">{pair.text}</p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {(["a", "b"] as const).map((side) => (
                  <div key={side} className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold uppercase">{side}</span>
                      <span className="text-xs text-muted-foreground">clip {side.toUpperCase()}</span>
                    </div>
                    <div className="mt-2">
                      <ClipPlayer clipPath={pair[side].clipPath} label={`Play clip ${side.toUpperCase()}`} variant="card" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Optional: what made the difference?
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {REASONS.map((r) => {
                    const active = reasons.includes(r);
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => toggleReason(r)}
                        className={`rounded-full border px-3 py-1 text-xs ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
              </div>

              {reveal ? (
                <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
                  <div className="text-sm font-medium">Vote recorded</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    A = <span className="font-mono text-foreground">{reveal.a}</span> · B ={" "}
                    <span className="font-mono text-foreground">{reveal.b}</span>
                    {reveal.winnerModel ? (
                      <>
                        {" "}
                        · you preferred <span className="font-mono text-foreground">{reveal.winnerModel}</span>
                      </>
                    ) : (
                      " · tie"
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={next}
                    className="mt-3 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
                  >
                    Next prompt →
                  </button>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={vote.isPending}
                    onClick={() => submit("a")}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    A sounds better
                  </button>
                  <button
                    type="button"
                    disabled={vote.isPending}
                    onClick={() => submit("b")}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    B sounds better
                  </button>
                  <button
                    type="button"
                    disabled={vote.isPending}
                    onClick={() => submit("tie")}
                    className="rounded-md border border-border px-4 py-2 text-sm disabled:opacity-50"
                  >
                    Tie
                  </button>
                  <button
                    type="button"
                    onClick={next}
                    className="ml-auto text-sm text-muted-foreground hover:text-foreground"
                  >
                    Skip →
                  </button>
                </div>
              )}
              {vote.isError ? (
                <p className="mt-2 text-xs text-destructive">{vote.error.message}</p>
              ) : null}
            </div>
          ) : null}

          {progress ? (
            <p className="mt-3 text-xs text-muted-foreground">
              You have rated {progress.voted} of {progress.total} prompts in this browser · rater{" "}
              <span className="font-mono">{raterId}</span>
            </p>
          ) : null}
        </section>

        <aside className="rounded-lg border border-border bg-card p-4 h-fit">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Live Elo</h2>
          {!board.data || board.data.voteCount === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No votes yet. Be the first listener.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {board.data.rows.map((r) => (
                <div key={r.model}>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-sm">{modelShort(r.model)}</span>
                    <span className="font-mono text-sm font-semibold">{fmtInt(r.elo)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    CI {fmtInt(r.ciLow)}–{fmtInt(r.ciHigh)} · {r.games} votes ·{" "}
                    {r.wins}W/{r.losses}L/{r.ties}T
                  </div>
                </div>
              ))}
              <p className="pt-1 text-[11px] leading-snug text-muted-foreground">
                {board.data.voteCount} votes across {board.data.votedPrompts} prompts. Bootstrap resamples =
                300, seed 42.
              </p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
