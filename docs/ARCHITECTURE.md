# Bulbul Arena — Architecture

> Companion to [`BUILD_PLAN.md`](./BUILD_PLAN.md) (what we ship and why) and [`EVALS.md`](./EVALS.md) (the evaluation spec).
> This file covers **how the system is put together** — module boundaries, data flow, invariants, config, reliability.

## 1. Constraints that shape the design

- **Hackathon deadline:** Dec 30, 2026. 5 days total; demo has to be bulletproof.
- **Main track:** Beta Testers (Bulbul v4 Pro). Judges score 90% by "full review"; 10% is the leaderboard (needs a repo that calls ≥ 1–3 Sarvam products, commits on ≥ 5 days, a README + live link/video).
- **Three counted products:** Bulbul (TTS), Saaras (STT), Sarvam 105B (chat). Keep exactly these in the code path.
- **Evaluations must be trustworthy:** every metric reproducible, unit-tested, and reported with a sample size.
- **Demo cannot depend on live API calls:** clips and reports are stored in the repo; the website reads from SQLite.

## 2. System in one picture

```mermaid
flowchart LR
  subgraph Offline["Offline: packages/harness (Bun CLI)"]
    CORP[corpus/prompts.json] --> RUN[run.ts]
    RUN -->|"POST /text-to-speech"| TTS[(Sarvam Bulbul)]
    TTS --> CLIP[data/clips/&lt;run_id&gt;.wav]
    CLIP --> WAV[analyzeWav — silence/clipping/latency]
    CLIP -->|"POST /speech-to-text"| STT[(Sarvam Saaras v4)]
    STT --> TE[evaluateTranscript — WER/CER/critical tokens]
    WAV --> SCORE[compositeScore + flags]
    TE --> SCORE
    SCORE --> DB[(SQLite via Drizzle — packages/db)]
    DB --> DRIFT[recalcDurationDrifts]
    DRIFT --> BUG[buildBugCards — Sarvam 105B judge]
    BUG --> DB
    DB --> REP[data/reports: results.csv, bug_cards.json/.md]
  end
  subgraph Online["Online: apps/web + apps/server + packages/api"]
    WEB[TanStack Router UI] -->|"tRPC"| API[apps/server Hono]
    API --> DB
    API -->|"static"| CLIP
  end
```

## 3. Module boundaries

| Module | Path | Responsibility | May do | Must not |
|---|---|---|---|---|
| **evals** | `packages/evals/src/*` | Pure evaluation math: normalization, WER/CER, critical tokens, WAV parsing/signal metrics, composite score, flags, Bradley–Terry + bootstrap, Krippendorff α | Pure functions + types | I/O, env, DB, network, API keys |
| **harness** | `packages/harness/src/*` | Offline pipeline: read corpus, call Sarvam APIs, write clips, run evals, persist runs/evals/bugs, export reports | Network, filesystem, DB (`@bulbul-arena/db`) | Render UI; hold business rules in web |
| **db** | `packages/db/src/*` | Drizzle schema (`arena.ts`) + LibSQL client | Schema, types, DB creation | Business logic |
| **api** | `packages/api/src/*` | tRPC routers for the website (scoreboard, arena votes, bugs, runs, MOS) | Read/write via `ctx.db` | Call Sarvam APIs directly |
| **server** | `apps/server/src/*` | Hono host: `/trpc/*`, static `/clips/:file`, `/api/health` | Host, CORS | — |
| **web** | `apps/web/src/*` | TanStack Router pages: `/`, `/arena`, `/bugs`, `/methodology` (+ `/studio` stretch) | Call tRPC, play audio | Hold secrets; compute stats |

**Rule of thumb:** any formula used on the web must come from `@bulbul-arena/evals` (or be computed once in `harness` and stored in `auto_evals`) so the scoreboard and the CSV cannot disagree.

## 4. Offline pipeline (the harness)

```
corpus → select slice → (dedupe by run_id) → TTS (per turn for dialogues) → concat WAV
      → save data/clips/<run_id>.wav → analyzeWav → Saaras STT (keyterms) → evaluateTranscript
      → compositeScore → upsert runs + auto_evals → recalcDurationDrifts
      → buildBugCards (105B judge) → exportReports
```

- **Entry point:** `packages/harness/src/cli.ts` (run with `bun run harness -- <flags>` from the repo root; env is loaded from `apps/server/.env`).
- **Slices:** `--model pro|baseline|all`, `--lang hi-IN,ta-IN`, `--category emotion`, `--limit n`, `--voice hi-IN=speaker`, `--force`, `--dry-run`, `--no-judge`, `--report`.
- **Corpus:** `corpus/prompts.json` (versioned). Prompt ids are immutable; add a new id instead of editing text.
- **Dialogue prompts** (`category: "conversation"`): `parseDialogue()` splits `SPEAKER_n:` turns; `SPEAKER_1` uses the primary voice, `SPEAKER_2` the secondary (falls back to primary if none configured); per-turn WAVs are concatenated with `concatWavs` (same sample rate, mono PCM16).
- **Sarvam calls (shapes from docs.sarvam.ai, fetched Dec 25 2026):**
  - TTS `POST /text-to-speech` → `{text, language_code, model, speaker?, pace, pitch, loudness, temperature, speech_sample_rate, output_audio_codec:"wav", enable_preprocessing}` → `{audios: [base64]}`. Sample rate fixed at **22050 Hz**, `enable_preprocessing: false` for all runs (comparability).
  - STT `POST /speech-to-text` (multipart) → `file`, `model=saaras:v4`, `language_code`, `mode` chosen per prompt by `resolveSttMode` (`auto`: `codemix` when an Indic prompt contains Latin words — English words stay Latin, Indic native, numbers digits; `transcribe` otherwise and for en-IN; override with `SAARAS_MODE`), `keyterms` (JSON array of critical names/latin terms, ≤ 50; v4 only).
  - Judge `POST /v2/chat/completions` → `{model: "sarvam-105b-conversations", messages, temperature: 0.1, max_tokens}` — same 105B weights, reasoning always off (the flagship `sarvam-105b` reasons by default and can burn the token budget before answering). The judge writes only the suggested fix; all card facts (title, transcripts, failed tokens, flags) are computed deterministically.
- **Retries:** transient failures (network, 429, 5xx) retried 3× with exponential backoff; 4xx bubbles up. One failed job never aborts the run — it is logged and counted.
- **Concurrency:** `HARNESS_CONCURRENCY` (default 3, clamp 1–8) via an async worker pool.

## 5. Identifiers & invariants

| Invariant | Enforcement |
|---|---|
| A run is identified by `prompt|model|voice|params` | `runIdFor()` = `sha256(...).slice(0,12)`; same inputs → same clip row, re-runs are idempotent |
| Clips are immutable | `data/clips/<run_id>.wav` written once; `--force` overwrites intentionally |
| Prompt ids are immutable | `prompts` inserted `onConflictDoNothing`; change text → new id |
| One vote per rater × pair | `votes` unique index on `(prompt_id, rater_id, run_a, run_b)` |
| Scores are reproducible | composite score formula lives only in `packages/evals/src/score.ts`; bootstrap seed fixed (42) |
| Secrets never reach the browser | `SARVAM_API_KEY` only in harness/server env; web uses tRPC |
| Reports are derived, not edited | `data/reports/*` regenerated from DB by `exportReports()` |

## 6. Data model (SQLite · Drizzle)

Schema: [`packages/db/src/schema/arena.ts`](../packages/db/src/schema/arena.ts) — re-exported from `@bulbul-arena/db`.

| Table | Key | Purpose |
|---|---|---|
| `models` | `model_id` | pro / baseline rows (`is_baseline`) |
| `prompts` | `prompt_id` | corpus mirror incl. `critical_json`, `tags_json`, `use_case` |
| `runs` | `run_id` | one synthesis (voice, params, clip path, latency, duration) |
| `auto_evals` | `run_id` | transcript, WER/CER, critical-token acc, numbers/names ok, tag leak, audio metrics, drift, score, details JSON |
| `votes` | `vote_id` | blind pairwise votes (`winner`: a/b/tie, reason tags, presentation order) |
| `mos_ratings` | `rating_id` | single-clip 1–5 naturalness/intelligibility/emotion ratings |
| `bug_reports` | `bug_id` (`BUG-<run_id>`) | reproducible failure cards with severity, expected/actual, suggested fix |

`local.db` lives at the repo root (gitignored). The harness resolves `file:` URLs relative to the repo root regardless of cwd (`resolveDatabaseUrl`). Reports (`data/reports/*`) and final clips (`data/clips/*.wav`) are committed for the demo.

## 7. Online layer (to build next)

- **tRPC routers** (`packages/api/src/routers/`): `scoreboard.board`, `arena.nextPair`, `arena.vote`, `runs.byPrompt`, `bugs.list`, `bugs.markdown`, `mos.submit`.
- **`/arena`**: server picks an unvoted pair for the session (randomized A/B order, model labels hidden), stores vote + reason chips; rejects duplicates via the unique index.
- **`/` scoreboard**: Elo + bootstrap CI from `bootstrapLeaderboard()` over `votes`, per language/use-case slice; n shown next to every row; worst lines link to `/bugs`.
- **`/clips/:file`**: Hono serves `data/clips` (or `public/clips`) as static audio.
- **`/methodology`**: renders the thresholds/weights/CI method from constants in `@bulbul-arena/evals` so the page cannot drift from code.

## 8. Config & environment

Loaded from `apps/server/.env` (varlock schema in `apps/server/.env.schema`, gitignored values):

| Var | Used by | Notes |
|---|---|---|
| `SARVAM_API_KEY` | harness, server | Indus key (`indus.sarvam.ai/key-management`) |
| `SARVAM_BASE_URL` | harness | default `https://api.sarvam.ai` |
| `BULBUL_MODEL_PRO` | harness | **confirm exact id from Discord** (default `bulbul:v4-pro`) |
| `BULBUL_MODEL_BASELINE` | harness | default `bulbul:v4-flash` |
| `SAARAS_MODEL` | harness | default `saaras:v4` |
| `SAARAS_MODE` | harness | default `auto` (per-prompt choice); or force `transcribe`/`translate`/`verbatim`/`translit`/`codemix` |
| `SARVAM_105B_MODEL` | harness | default `sarvam-105b-conversations` |
| `BULBUL_PRO_VOICES_JSON` | harness | per-language `{primary, secondary}` override for the pro model (from Discord voice guide) |
| `BULBUL_BASELINE_VOICES_JSON` | harness | same for baseline; defaults are v4-flash personas from the docs (hi: `aparna_hi_customer` / `shubh_hi_ecomm`, en: `shubh_enhi_banking` / `sanchita_en_companion`; ta: model default) |
| `HARNESS_CONCURRENCY` | harness | default 3 (1–8) |
| `HARNESS_SAMPLE_RATE` | harness | default 22050 |
| `HARNESS_TIMEOUT_MS` | harness | default 120000 |
| `DATABASE_URL` | all | default `file:../../local.db` (repo root) |

## 9. Testing strategy

- **Unit / property tests (83 today):** every evals module has tests (`bun test`): normalization, Levenshtein/WER/CER, critical tokens (OTP, ₹, names, code-mix), WAV silence/clipping/concatenation, composite score + flags, Bradley–Terry + bootstrap determinism, Krippendorff α, CLI args, config, `runIdFor`, reports CSV/markdown, and the Sarvam client against a mocked `fetch`.
- **Synthetic golden audio:** 10 ms tones + silence windows validate signal metrics (known leading/trailing silence, peak, clipping).
- **Dry run:** `bun run harness -- --dry-run --limit 3` prints planned `run_id`s without network.
- **Live smoke (when credits are in):** run 1 prompt on the baseline model, confirm it writes clip + eval row + CSV row; then run full slice.
- **Acceptance checks:** `bun test`, `bun run check-types`, `bun run harness -- --dry-run`, `bun run db:push`.

## 10. Security & privacy

- No secrets committed; `.env` is gitignored, `.env.schema` holds names/format only.
- Rater ids stored hashed with `RATER_SALT` before submission (planned in `/arena`).
- No voice cloning on the arena (catalog voices only) — avoids consent questions in a demo.
- API key never sent to the client; the web talks only to our tRPC endpoints.

## 11. Open decisions (blocked on Discord)

1. Exact **Bulbul v4 Pro model id** and **voice ids** + whether the API contract matches `bulbul:v4-flash` (docs list only `v4-flash` and `v3` today).
2. Whether v4 Pro accepts **emotion/sound tags** (`<whisper>`, `[LAUGH]`) and their syntax → sets `tag_leak` tests.
3. Rate limits / credit budget → adjust `HARNESS_CONCURRENCY` and corpus size.
4. Whether final submission requires the track choice in a specific Discord form (site says final details before Dec 30).
