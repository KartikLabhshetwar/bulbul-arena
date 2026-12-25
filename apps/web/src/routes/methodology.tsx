import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { fmtPct } from "@/utils/format";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/methodology")({
  component: MethodologyComponent,
});

const REPO = "https://github.com/KartikLabhshetwar/bulbul-arena";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function MethodologyComponent() {
  const summary = useQuery(trpc.arena.summary.queryOptions());
  const t = summary.data?.thresholds;
  const board = useQuery(trpc.arena.leaderboard.queryOptions());

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">How the scores work</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Methodology</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Everything on this site is reproducible from the public repo:{" "}
        <a className="underline" href={`${REPO}/blob/main/docs/EVALS.md`}>
          docs/EVALS.md
        </a>{" "}
        and{" "}
        <a className="underline" href={`${REPO}/blob/main/docs/ARCHITECTURE.md`}>
          docs/ARCHITECTURE.md
        </a>
        .
      </p>

      <Section title="What we test">
        <p>
          A scripted corpus across three languages (Hindi, English-India, Tamil) in six categories: code-mixing,
          names &amp; places, numbers &amp; money, emotion, long narration and two-speaker conversation. Prompt
          ids are immutable; each prompt names its critical tokens (amounts, dates, OTP digits, names, Latin words
          inside Indic sentences).
        </p>
        <p>
          Both models run with the same generation settings (22050 Hz WAV, temperature 0.6, pace 1.0, pitch 0.0,
          loudness 1.0, preprocessing off) and the same voice per language.
        </p>
      </Section>

      <Section title="Round-trip automatic evaluation">
        <p>
          Each clip is sent to Saaras v4 for transcription (<code>mode=auto</code>: <code>codemix</code> for
          code-mixed Indic prompts, <code>transcribe</code> for single-script prompts). Prompt and transcript are
          normalised identically before comparison: Indic digits → ASCII, currency words/symbols → <code>rs</code>,
          spoken number words → digits, date order canonicalised, control tags and speaker labels stripped (both
          prompt and transcript).
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>WER and CER are computed on a canonical token stream (spoken currency markers dropped).</li>
          <li>
            Critical-token accuracy checks only the tokens that change meaning: amounts, dates, OTP digit strings,
            names, and Latin words in code-mix prompts.
          </li>
          <li>
            Audio checks read the WAV directly: leading/trailing silence (10 ms RMS vs −40 dBFS), clipping share,
            peak/RMS, duration drift vs the prompt median, and API latency.
          </li>
        </ul>
        <p>
          <span className="font-medium text-foreground">Composite score (0–100)</span> = 0.40 × critical-token
          accuracy + 0.30 × (1 − WER) + 0.30 × (1 − audio defect penalty), where the penalty is capped at 1 from
          leading silence, clipping and duration drift.
        </p>
      </Section>

      <Section title="Flags & bug cards">
        <p>
          Critical-token failures (wrong number, wrong name, spoken control tag) are P0 on their own. WER-based
          flags need CER corroboration to avoid Indic word split/join false positives (e.g.{" "}
          <span className="font-mono">கோயம்புத்தூரில் இருந்து</span> vs{" "}
          <span className="font-mono">கோயம்புத்தூரிலிருந்து</span> has WER 22%, CER 6%).
        </p>
        {t ? (
          <div className="mt-2 overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Flag</th>
                  <th className="px-3 py-2 font-medium">Threshold</th>
                  <th className="px-3 py-2 font-medium">Severity</th>
                </tr>
              </thead>
              <tbody className="font-mono text-xs">
                <tr className="border-t border-border">
                  <td className="px-3 py-2">wrong_number / wrong_name / tag_leak</td>
                  <td className="px-3 py-2">boolean fail</td>
                  <td className="px-3 py-2">P0</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="px-3 py-2">high_wer</td>
                  <td className="px-3 py-2">
                    wer &gt; {t.werFlag} &amp; cer &gt; {t.cerFlag}
                  </td>
                  <td className="px-3 py-2">P0</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="px-3 py-2">mid_wer</td>
                  <td className="px-3 py-2">
                    wer &gt; {t.werHigh} &amp; cer &gt; {t.cerHigh}
                  </td>
                  <td className="px-3 py-2">P1</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="px-3 py-2">leading_silence / clipping / duration_drift</td>
                  <td className="px-3 py-2">
                    &gt; {t.leadingSilenceMs} ms / &gt; {t.clippingPct}% / &gt; {t.durationDriftPct}%
                  </td>
                  <td className="px-3 py-2">P1</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
        <p>
          Each flagged run is re-transcribed with Saaras <code>verbatim</code> (numbers kept as words) and both
          transcripts go to Sarvam 105B, which writes a short title, explanation and suggested fix as strict JSON.
          Example caught by this: audio saying <span className="font-mono">எண்ணூற்று ஐம்பது</span> (850) while
          digit mode wrote <span className="font-mono">₹250</span> — an STT formatting failure, not a TTS misread.
        </p>
      </Section>

      <Section title="Blind human votes">
        <p>
          Arena pairs are the same prompt from both models, ordered by a hash of prompt + rater id so order is
          stable per rater but balanced across raters. Model identities stay hidden until after the vote. Votes
          are stored with rater id, clip order and optional reason tags.
        </p>
        <p>
          Preference is fitted with a Bradley–Terry model and reported on a 1000-anchored Elo scale, with 95%
          confidence intervals from 300 seeded bootstrap resamples. No rank is shown without votes; sample size
          and CI are always displayed next to the number. Votes are currently{" "}
          <span className="font-medium text-foreground">{board.data ? board.data.voteCount : "…"}</span> across{" "}
          <span className="font-medium text-foreground">{board.data ? board.data.votedPrompts : "…"}</span>{" "}
          prompts.
        </p>
      </Section>

      <Section title="Limitations">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            The round trip measures TTS <em>and</em> STT together. We reduce STT artefacts with per-prompt mode,
            keyterms, normalisation and the verbatim cross-check, but it never fully separates the two stages.
          </li>
          <li>Corpus is deliberately small and hand-written; this is a stress probe, not a benchmark of average speech.</li>
          <li>Audio silence/clipping thresholds are heuristics and are shown as flags for human triage, not quality scores.</li>
          <li>Elo intervals are wide with few voters — treat early ranks as directional, and read the CI.</li>
        </ul>
      </Section>

      <Section title="Reproduce">
        <pre className="overflow-x-auto rounded bg-muted/50 p-3 font-mono text-xs text-foreground">
{`git clone ${REPO}
cd bulbul-arena && bun install
cp apps/server/.env.example apps/server/.env   # add SARVAM_API_KEY
bun run db:push
bun run harness            # corpus → Bulbul → Saaras → evals → reports
bun run harness -- --regrade   # re-score stored clips offline
bun run dev                # web on :3001, API on :3000`}
        </pre>
        <p className="text-xs">
          Auto score averages currently range{" "}
          {summary.data
            ? summary.data.models
                .map((m) => `${m.modelId} ${m.avgScore === null ? "—" : m.avgScore.toFixed(1)}`)
                .join(" · ")
            : "…"}{" "}
          on {summary.data ? fmtPct(summary.data.counts.promptsWithRuns / Math.max(1, summary.data.counts.prompts), 0) : "…"} of
          the corpus.
        </p>
      </Section>
    </main>
  );
}
