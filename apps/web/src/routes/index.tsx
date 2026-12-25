import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import { ClipPlayer } from "@/components/clip-player";
import { ENV } from "@/env";
import { clipUrl } from "@/utils/rater";
import { fmtInt, fmtNum, fmtPct, languageLabel, modelShort } from "@/utils/format";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/")({
  component: HomeComponent,
});

function Stat({ value, label, hint }: { value: string; label: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-2xl font-semibold tracking-tight">{value}</div>
      <div className="mt-0.5 text-sm text-muted-foreground">{label}</div>
      {hint ? <div className="mt-1 text-xs text-muted-foreground/80">{hint}</div> : null}
    </div>
  );
}

function HomeComponent() {
  const summary = useQuery(trpc.arena.summary.queryOptions());
  const board = useQuery(trpc.arena.leaderboard.queryOptions());
  const data = summary.data;
  const leaderboard = board.data;

  const eloByModel = new Map(
    (leaderboard?.rows ?? []).map((r) => [r.model, r]),
  );

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
        Sarvam Year-End Hackathon · Beta Testers track
      </p>
      <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
        Bulbul Arena — we tried to break Sarvam&apos;s newest voice, in public.
      </h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        A reproducible evaluation of <span className="font-medium text-foreground">Bulbul v4 Pro</span> against{" "}
        <span className="font-medium text-foreground">Bulbul v4 Flash</span> across Hindi, English (India) and
        Tamil: scripted hard prompts, round-trip scoring with Saaras v4, signal checks, and blind human votes.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          to="/arena"
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Vote in the blind arena
        </Link>
        <Link to="/bugs" className="rounded-md border border-border px-4 py-2 text-sm font-medium">
          Read the bug cards
        </Link>
        <Link to="/methodology" className="rounded-md px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
          How we score it →
        </Link>
      </div>

      {summary.isLoading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading evaluation data…</p>
      ) : summary.isError ? (
        <p className="mt-8 text-sm text-destructive">
          Could not reach the API at {ENV.VITE_SERVER_URL}. Run <code>bun run dev</code>.
        </p>
      ) : data ? (
        <>
          <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat value={`${data.counts.promptsWithRuns}/${data.counts.prompts}`} label="prompts evaluated" />
            <Stat value={fmtInt(data.counts.runs)} label="clips generated" hint="2 models × prompts" />
            <Stat value={fmtInt(data.counts.votes)} label="blind votes" />
            <Stat
              value={`${data.counts.bugs}`}
              label="bug cards"
              hint={`${data.counts.p0Bugs} P0 · ${data.counts.p1Bugs} P1`}
            />
            <Stat value={`${data.counts.languages}`} label="languages" hint={`${data.counts.categories} categories`} />
          </section>

          <section className="mt-10">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-semibold tracking-tight">Scoreboard</h2>
              <span className="text-xs text-muted-foreground">Auto score 0–100 · Elo from blind votes</span>
            </div>
            <div className="mt-3 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">Auto score</th>
                    <th className="px-3 py-2 font-medium">WER</th>
                    <th className="px-3 py-2 font-medium">CER</th>
                    <th className="px-3 py-2 font-medium">Critical tokens</th>
                    <th className="px-3 py-2 font-medium">Avg latency</th>
                    <th className="px-3 py-2 font-medium">Flags P0 / P1</th>
                    <th className="px-3 py-2 font-medium">Human Elo (95% CI)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.models.map((m) => {
                    const elo = eloByModel.get(m.modelId);
                    return (
                      <tr key={m.modelId} className="border-t border-border">
                        <td className="px-3 py-2">
                          <div className="font-medium">{m.displayName}</div>
                          <div className="text-xs text-muted-foreground">
                            {m.isBaseline ? "baseline" : "Beta Testers model"} · {m.runs} clips
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono">{fmtNum(m.avgScore, 1)}</td>
                        <td className="px-3 py-2 font-mono">{fmtPct(m.avgWer)}</td>
                        <td className="px-3 py-2 font-mono">{fmtPct(m.avgCer)}</td>
                        <td className="px-3 py-2 font-mono">{fmtPct(m.avgCriticalAcc, 0)}</td>
                        <td className="px-3 py-2 font-mono">{fmtInt(m.avgLatencyMs)} ms</td>
                        <td className="px-3 py-2 font-mono">
                          {m.p0} / {m.p1}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {elo ? (
                            <>
                              {fmtInt(elo.elo)}{" "}
                              <span className="text-xs text-muted-foreground">
                                [{fmtInt(elo.ciLow)}–{fmtInt(elo.ciHigh)}] · {elo.games} votes
                              </span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">no votes yet</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Elo is anchored at 1000 with bootstrap 95% CIs. No Elo rank is published without votes; auto score ={" "}
              0.4 × critical-token accuracy + 0.3 × (1 − WER) + 0.3 × (1 − audio-defect penalty).
            </p>
          </section>

          <section className="mt-10 grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">By category</h2>
              <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Category</th>
                      {data.models.map((m) => (
                        <th key={m.modelId} className="px-3 py-2 font-medium">
                          {modelShort(m.modelId)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.byCategory.map((row) => (
                      <tr key={row.category} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{row.category}</td>
                        {data.models.map((m) => {
                          const cell = row.models[m.modelId];
                          return (
                            <td key={m.modelId} className="px-3 py-2 font-mono">
                              {cell?.avgScore !== null && cell?.avgScore !== undefined
                                ? `${fmtNum(cell.avgScore, 1)} (n=${cell.n})`
                                : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">By language</h2>
              <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Language</th>
                      {data.models.map((m) => (
                        <th key={m.modelId} className="px-3 py-2 font-medium">
                          {modelShort(m.modelId)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.byLanguage.map((row) => (
                      <tr key={row.language} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{languageLabel(row.language)}</td>
                        {data.models.map((m) => {
                          const cell = row.models[m.modelId];
                          return (
                            <td key={m.modelId} className="px-3 py-2 font-mono">
                              {cell?.avgScore !== null && cell?.avgScore !== undefined
                                ? `${fmtNum(cell.avgScore, 1)} (n=${cell.n})`
                                : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold tracking-tight">Lowest-scoring clips</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Worst auto scores across both models — each is worth a human listen.
            </p>
            <div className="mt-3 space-y-3">
              {data.worstRuns.slice(0, 5).map((r) => (
                <div key={r.runId} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-muted px-2 py-0.5 font-mono">{r.promptId}</span>
                      <span className="rounded bg-muted px-2 py-0.5">{r.category}</span>
                      <span className="rounded bg-muted px-2 py-0.5">{languageLabel(r.language)}</span>
                      <span className="rounded bg-muted px-2 py-0.5 font-mono">{r.modelId}</span>
                    </div>
                    <div className="font-mono text-sm">
                      score <span className="font-semibold">{fmtNum(r.score, 1)}</span>
                    </div>
                  </div>
                  <p className="mt-2 text-sm">{r.promptText.replace(/\n/g, " / ")}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    transcript: {r.transcript ?? "—"}
                  </p>
                  <div className="mt-2"><ClipPlayer clipPath={r.clipPath} label="Play clip" /></div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
