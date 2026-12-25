# Bulbul Arena

**Blind-preference arena + torture suite for Sarvam's Bulbul v4 Pro.**
Built for the **Sarvam Year-End Hackathon (Dec 25–30, 2026)** — main track: **Beta Testers**.

We push Bulbul v4 Pro's new voices to the limit across Indian languages, score them with blind human votes (Bradley–Terry Elo) and Saaras round-trip metrics, and turn every failure into a reproducible **bug card** for the Sarvam team.

- 📄 Full build plan, spec, architecture & eval design: [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md)
- 🎯 Track: Beta Testers — Bulbul v4 Pro
- 🧪 Products: **Bulbul** (TTS) · **Saaras** (STT round-trip) · **Sarvam 105B** (explain / suggested fix)

## Status (scaffold)

- [x] Monorepo scaffolded with `create-better-t-stack` (Bun + TanStack Router + Hono + tRPC + Drizzle/SQLite)
- [x] Build plan / spec / eval design in `docs/BUILD_PLAN.md`
- [x] DB schema for models, prompts, runs, auto-evals, votes, MOS, bug reports
- [x] Seed corpus: 18 prompts (6 categories × 3 languages) in `corpus/prompts.json`
- [ ] `packages/harness`: Sarvam clients, runner, metrics, Elo, bug cards
- [ ] Web pages: `/`, `/arena`, `/bugs`, `/methodology`
- [ ] Run corpus → collect ratings → deploy → demo

## Stack

- **Monorepo:** Bun workspaces (from `create-better-t-stack` 3.49.7)
- **Web:** TanStack Router + React 19 + Vite + Tailwind 4 (`apps/web`, port 3001)
- **Server:** Hono on Bun (`apps/server`, port 3000)
- **API:** tRPC v11 (`packages/api`)
- **DB:** SQLite / LibSQL + Drizzle ORM (`packages/db`)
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
```

### Environment variables (`apps/server/.env`)

| Var | Purpose |
|---|---|
| `DATABASE_URL` | SQLite file, default `file:../../local.db` |
| `SARVAM_API_KEY` | Indus API key (`indus.sarvam.ai/key-management`) |
| `SARVAM_BASE_URL` | `https://api.sarvam.ai` |
| `BULBUL_MODEL_PRO` | Bulbul v4 Pro model id — **from Discord** |
| `BULBUL_MODEL_BASELINE` | Best public Bulbul model id for A/B comparison |
| `SAARAS_MODEL` | Saaras STT model for round-trip WER |
| `SARVAM_105B_MODEL` | `sarvam-105b` (failure explainer / fix) |
| `RATER_SALT` | Salt for hashing rater ids |

## Repo layout

```
apps/
  web/                TanStack Router UI (routes: /, /arena, /bugs, /methodology, /studio)
  server/             Hono app: /trpc/*, /clips/:file, /api/health
packages/
  api/                tRPC routers: scoreboard, arena, bugs, runs, mos
  db/                 Drizzle schema (src/schema/arena.ts) + LibSQL client
  ui/                 shared UI components
  config/             shared tsconfig
corpus/
  prompts.json        seed prompts (expand to 60: 6 categories × 3 languages)
data/
  clips/              WAV clips (run_id.wav) — committed for deploy
  reports/            bug_cards.json / .md, results.csv
docs/
  BUILD_PLAN.md       end-to-end plan: spec, architecture, evals, 5-day timeline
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
