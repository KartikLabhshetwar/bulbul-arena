# Bulbul Arena

**Blind-preference arena + torture suite for Sarvam's Bulbul v4 Pro.**
Built for the **Sarvam Year-End Hackathon (Dec 25–30, 2026)** — main track: **Beta Testers**.

**Live site (Cloudflare Containers):** https://bulbul-arena.kartik-labhshetwar.workers.dev · **Submission pack:** [`docs/SUBMISSION.md`](docs/SUBMISSION.md) · **Deploy runbook:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

We push Bulbul v4 Pro's new voices to the limit across Indian languages, score them with blind human votes (Bradley–Terry Elo) and Saaras round-trip metrics, and turn every failure into a reproducible **bug card** for the Sarvam team.

- 📄 Docs: [**Build plan**](docs/BUILD_PLAN.md) · [**Architecture**](docs/ARCHITECTURE.md) · [**Evaluation spec**](docs/EVALS.md) · [**Submission pack**](docs/SUBMISSION.md)
- 🎯 Track: Beta Testers — Bulbul v4 Pro
- 🧪 Products: **Bulbul** (TTS) · **Saaras** (STT round-trip) · **Sarvam 105B** (explain / suggested fix)

## Status

- [x] Monorepo scaffolded with `create-better-t-stack` (Bun + TanStack Router + Hono + tRPC + Drizzle/SQLite)
- [x] Plan: `docs/BUILD_PLAN.md`, architecture (`docs/ARCHITECTURE.md`), eval spec (`docs/EVALS.md`)
- [x] DB schema for models, prompts, runs, auto-evals, votes, MOS, bug reports
- [x] Corpus: **108 prompts** (6 categories × 3 languages × 6) with `critical` annotations
- [x] **`packages/evals`**: normalization (en/hi/ta numbers, dates, currency, tags, phone groups, ordinals, Tamil clusters), WER/CER, fuzzy critical names, WAV signal metrics, composite score, CER-corroborated flags, Bradley–Terry Elo + bootstrap, Krippendorff α — 92 tests
- [x] **`packages/harness`**: Sarvam client (Bulbul / Saaras / Sarvam 105B), auto STT mode, resumable runner, dialogue concat, verbatim-checked bug cards, offline `--regrade`, CSV + Markdown reports
- [x] Live run with credits: **216 clips** (108 prompts × 2 models), 216 auto-evals, **6 P0 bug cards**, full regrade pipeline
- [x] Web app: dashboard, blind arena (votes → Elo + CI), bug cards, methodology
- [x] Single-origin deploy build (Hono serves web dist + tRPC + clips) + Dockerfile
- [x] **Deployed on Cloudflare Containers** (Worker + Durable Object + single Container) — live at https://bulbul-arena.kartik-labhshetwar.workers.dev
- [x] Vote/MOS snapshot → Durable Object storage, restored after container cold start (see `docs/DEPLOYMENT.md`)
- [ ] Collect real human arena votes
- [x] Corpus expanded to 108 prompts / 216 clips (3× previous seed)
- [ ] Optional: grow corpus beyond 108 prompts
- [x] Web pages: `/`, `/arena`, `/bugs`, `/methodology` (verified in browser; Blind Arena vote flow + Elo verified)
- [ ] Demo video + final submission (copy in `docs/SUBMISSION.md`)

## Stack

- **Monorepo:** Bun workspaces (from `create-better-t-stack` 3.49.7)
- **Web:** TanStack Router + React 19 + Vite + Tailwind 4 (`apps/web`, port 3001)
- **Server:** Hono on Bun (`apps/server`, port 3000)
- **API:** tRPC v11 (`packages/api`)
- **DB:** SQLite / LibSQL + Drizzle ORM (`packages/db`)
- **Evals:** pure TypeScript evaluation library (`packages/evals`) — no I/O, fully unit-tested
- **Harness:** offline Bun CLI (`packages/harness`) — corpus → Bulbul → Saaras → metrics → bug cards → reports
- **Env:** varlock typed schemas (`apps/server/.env.schema`)

## Quickstart

```bash
bun install

# 1. Fill env (apps/server/.env) — get a key from https://indus.sarvam.ai/key-management
#    and the Bulbul v4 Pro model id + voice list from the hackathon Discord.
#    Then regenerate typed env:
bun run env:generate

# 2. Create the local SQLite schema
bun run db:push

# 3. Run web + server
bun run dev
#    web  → http://localhost:3001
#    API  → http://localhost:3000  (tRPC at /trpc)

# 4. Evaluation harness (uses apps/server/.env automatically)
bun test                                     # unit + mocked tests
bun run harness -- --dry-run --limit 3       # planned runs, no API calls
bun run harness -- --model baseline --limit 2  # live smoke with credits
bun run harness                              # full corpus × both models
bun run harness -- --report                  # rebuild data/reports/*
```

### Environment variables (`apps/server/.env`)

| Var | Purpose |
|---|---|
| `DATABASE_URL` | SQLite file, default `file:../../local.db` |
| `SARVAM_API_KEY` | Indus API key (`indus.sarvam.ai/key-management`) |
| `SARVAM_BASE_URL` | `https://api.sarvam.ai` |
| `BULBUL_MODEL_PRO` | Bulbul v4 Pro model id — **from Discord** |
| `BULBUL_MODEL_BASELINE` | Best public Bulbul model id for A/B comparison (default `bulbul:v4-flash`) |
| `BULBUL_PRO_VOICES_JSON` | Per-language `{primary,secondary}` speaker map for v4 Pro (from Discord voice guide) |
| `BULBUL_BASELINE_VOICES_JSON` | Same for baseline; defaults are v4-flash personas (hi/en-IN) and model default for ta-IN |
| `SAARAS_MODEL` | Saaras STT model for round-trip WER (default `saaras:v4`) |
| `SARVAM_105B_MODEL` | `sarvam-105b-conversations` (same 105B, reasoning off — failure explainer / fix) |
| `SAARAS_MODE` | STT output mode, default `auto` — `codemix` for code-mixed Indic prompts, `transcribe` for single-script (`--regrade` re-scores stored clips offline) |
| `RATER_SALT` | Salt for hashing rater ids |
| `HARNESS_CONCURRENCY` / `HARNESS_SAMPLE_RATE` / `HARNESS_TIMEOUT_MS` | harness tuning (3 / 22050 / 120000) |

## Repo layout

```
apps/
  web/                TanStack Router UI (routes: /, /arena, /bugs, /methodology, /studio)
  server/             Hono app: /trpc/*, /clips/:file, /api/health
packages/
  api/                tRPC routers: scoreboard, arena, bugs, runs, mos
  db/                 Drizzle schema (src/schema/arena.ts) + LibSQL client
  evals/              pure eval library: normalize, WER/CER, critical tokens, WAV metrics, score, flags, Elo, alpha (+ tests)
  harness/            Sarvam client, runner CLI, bug cards, reports (+ tests)
  ui/                 shared UI components
  config/             shared tsconfig
corpus/
  prompts.json        108 prompts (6 categories × 3 languages × 6; add a new id to extend)
data/
  clips/              WAV clips (run_id.wav) — committed for deploy
  reports/            bug_cards.json / .md, results.csv
docs/
  BUILD_PLAN.md       end-to-end plan: spec, architecture, evals, 5-day timeline
  ARCHITECTURE.md     module boundaries, data flow, invariants, config, testing
  EVALS.md            full evaluation spec: metrics, formulas, human protocol, meta-eval
```

## Eval design in one screen

- **Categories:** `code-mix`, `names-places`, `numbers-money`, `emotion`, `long-narration`, `conversation`
- **Auto-eval:** Saaras round-trip WER/CER, critical-token accuracy (₹ / dates / names / OTP), tag leaks, leading silence, clipping, duration drift, latency → composite score + flagged bugs
- **Human eval:** blind A/B preference votes → Bradley–Terry Elo with bootstrap 95% CI, per language × use-case; attention checks; Krippendorff α
- **Bug cards:** reproducible IDs, evidence clips, severity P0–P2, suggested fix (Sarvam 105B) → pasted into the official feedback form

Every number on the scoreboard gets a definition, a sample size (`n`), and a confidence interval. See `docs/BUILD_PLAN.md` §4.

## Hackathon checklist

- [ ] Public repo · commits on 5 distinct days
- [ ] 3 verified products in code: `bulbul`, `saaras`, `sarvam-105b`
- [ ] Live link + README + 60–90 s demo video
- [ ] 2 social posts tagging @SarvamAI + @SarvamForDevs (submitted via the site)
- [ ] 2 detailed feedback forms (Tally) using the bug cards
- [ ] Main track **Beta Testers** picked at final submission (details on Discord before Dec 30)

## References that shaped the format

- VoxClash TTS 2.0 — Deccan Benchmarks (per-language, per-use-case boards)
- Cekura Voice Arena ("best by line", reasons, "how we tested")
- Devpost Voice Arena (auto-test → detect → fix → re-test loop)
- ElevenLabs Warsaw grand prize (branching sci-fi audiobook) & Worldwide winner `gibberlink`
