# Bulbul v4 Pro Arena — End-to-End Build Plan

**Hackathon:** Sarvam Year-End Hackathon (Dec 25–30, 2026 · online · solo or ≤4)
**Main track:** Beta Testers — Bulbul v4 Pro
**One-liner:** *A blind-preference arena + torture suite for Bulbul v4 Pro — real scores, real failures, real bug cards — plus a branching audio-drama studio built on its new voices.*

---

## 0. TL;DR — what we ship

1. **Blind-preference Arena (the scoreboard):** humans listen to two clips of the same line (different models/voices) without knowing which is which, vote "which sounds more natural", and the site computes an **Elo/bradley–terry leaderboard** per language and per use-case (support, billing, news, appointment). Includes "worst lines" and a methodology page.
2. **Conversation Torture:** multi-speaker dialogues, emotion switches mid-sentence, interruption/overlap, long-form narration — measured automatically + rated by humans.
3. **Bug cards:** machine-generated, reproducible failure reports (prompt → audio → expected vs actual → severity → suggested fix), exported as JSON/Markdown and pasted into the official feedback form.
4. **Stretch / creative half (track says "creative apps or test harnesses"):** a **branching-path audio drama** in Hindi/Tamil (you choose the next line) using Bulbul v4 Pro's new expressive voices, plus a 20-second "two Bulbul agents talking" viral clip.
5. **Live link + 60–90 s demo video + README + 2 social posts + 2 feedback-form submissions.**

**Sarvam products (exactly 3 counted = 30 leaderboard pts):**
- **Bulbul** (TTS) — the subject under test (`bulbul`, `text_to_speech` must appear in code)
- **Saaras** (STT) — round-trip intelligibility (`saaras`, `speech_to_text`)
- **Sarvam 105B** (`sarvam-105b`) — failure explanation, suggested fix, judge rubric

Do **not** add a 4th product to the code just for points — max 3 count.

---

## 1. Hackathon rules & scoring (what we must satisfy)

| Item | Fact |
|---|---|
| Track choice | Pick **one main track** at final submission; Beta Testers is one of the 8 tracks; each track has **1 winner + mystery reward**; a team can win only one track |
| Final submission | Details shared on **Discord before Dec 30** (main-track choice happens there, not in the site update form) |
| Leaderboard weight | **10%** of final score; judges' full review = **90%** |
| Leaderboard max | 100 pts = Stage 25 (started 5 / building 15 / shipped 25) + 3 verified products ×10 + 5 commit days ×3 + 2 approved posts ×10 + 2 feedback kudos ×5 |
| "Shipped" rubric | Repo **README with setup steps** + **working link or demo video** |
| Feedback | Site says: *"Found a bug, rough edge, or improvement idea … Submit detailed feedback with your registered email to earn 5 community points"* (max 2) → our bug cards are the raw material |
| Social posts | X / LinkedIn / Instagram / Threads / YouTube / … tag **@SarvamAI** and **@SarvamForDevs**, add each link via the site's "Add a social post" form |
| Update form | Latest answers win; we resubmit at each stage (started → building → shipped) |
| Beta Testers track text | *"Push its new voices to the limit, build creative apps or wild test harnesses, and share hands-on product feedback with the Sarvam team."* Access details + client guide + voice descriptions come from **Discord** |
| Products the scanner looks for | Bulbul: `bulbul, text_to_speech, text-to-speech, texttospeech` · Saaras: `saaras, saarika, speech_to_text, speech-to-text, speechtotext` · Sarvam 105B: `sarvam-105b, sarvam-30b` |

---

## 2. Positioning — what already exists in Beta Testers (as of Dec 25, ~7 repos)

| Entrant | Their angle | Our difference |
|---|---|---|
| `Alafedoyinsola/tagcheck` | Fact-checks the TTS docs' claims (emotion/sound tags), 11 languages, verdict per claim | We don't claim-test; we **rank voices by blind human preference** |
| `Gourav-Shetty/sarvam-break-lab` (ChaosVoice) | Autonomous fuzzer — 105B mutates prompts, Saaras+ffmpeg judge 0–100 + "healer" | We use a **fixed, realistic corpus + human Elo**, not generated fuzz |
| `Kulraj69/sarvam-tts-hinglish-bakeoff` | 20 call-centre Hinglish/Punjabi lines, bake-off | We cover **multiple languages & use-cases** with a live public voter UI |
| `Optimus2007/voice-breaker` | Failure search + shrink to minimal breaking text | We produce **human-rated leaderboard + bug cards**, shrinking is optional |
| `SynthReaper/directors-booth` | Dubbing direction studio, 3-way player | Different: our creative half is **branching audio drama** |
| `VedrajSingh21/shruti` | Local-first speech research workbench | Our focus is a **live arena with voters and published rankings** |
| `subratomandal/prosody` | Directs voice, checks takes, retries | We test **conversation & emotion shift**, not single-line retakes |

**Wedge (the thing nobody has):** a **public, blind, human-preference Elo leaderboard** for Bulbul v4 Pro per language × per use-case + **conversation torture** + **reproducible bug cards**. Reference formats that already win globally: VoxClash TTS (Deccan Benchmarks), Cekura Voice Arena, and Devpost "Voice Arena" (auto-test → detect → fix → re-test).

---

## 3. Product spec

### 3.1 Users / jobs

| User | Job | Sees |
|---|---|---|
| Sarvam TTS team (primary "customer") | "Where does v4 Pro fail, and how bad?" | Scoreboard, per-category losses, bug cards with audio + IDs, suggested fixes |
| Hackathon judge / voter | "Does this work? Is it real?" | 10-second demo: pick the better clip → leaderboard updates → worst clips → bug card |
| Rater (peer from Discord) | "Rate 5 pairs in 2 minutes" | `/arena` page: blind A/B player, vote, next |
| Builder (us) | Run it weekly | `harness` CLI + DB |

### 3.2 Core objects

- **Prompt** — one line to be spoken (`id`, `category`, `language`, `text`, `tags`, `difficulty`, `notes`)
- **Run** — one synthesis: `(prompt, model, voice, params)` → audio file + latency + duration
- **Auto-eval** — metrics per run (WER, critical-token accuracy, artifacts, score)
- **Vote** — blind pairwise preference by a rater
- **MOS rating** — 1–5 naturalness / intelligibility / emotion-match per clip
- **Bug card** — human-readable reproducible failure with evidence + suggested fix
- **Elo board** — aggregated ranking per language/use-case from votes

### 3.3 Pages & flows

```
/            Scoreboard: header stats · model leaderboard (Elo ± CI) · per-language tabs
             · per-use-case leaderboard · worst-10 clips (audio + why) · "How we tested" link
/arena       Blind A/B: same prompt, two clips, random order, no labels.
             Vote: A better | B better | Tie — optional reason chips
             (unclear / wrong word / wrong number / robotic / accent / emotion / other)
/bugs        Bug cards, filter by severity/category; each card has audio, prompt,
             expected, actual, repro ID, suggested fix; "Copy for Tally" button
/methodology Metric definitions, rater count, sample sizes, CI method, disclaimers, seed
/studio      (stretch) Branching audio drama: choose the next line, v4 Pro voices act it
```

### 3.4 MVP vs stretch vs cut

**MVP (must exist by end of Dec 27):**
- 108-prompt corpus, 3 languages (Hindi, English-India, Tamil) × 6 categories × 6 prompts each
- Auto-eval for all clips; 2 models (v4 Pro + the best public baseline available on Indus — confirm in Discord)
- `/arena` blind vote + `/` Elo leaderboard + `/bugs` list
- 1 conversational dialogue test
- 1 bug card template working

**Stretch (only if MVP is solid):**
- 6 more languages (auto-eval only, no human votes)
- Branching audio drama `/studio`
- "two Bulbul agents talking" 20 s clip
- MOS single-clip ratings

**Cut without guilt:**
- Acoustic embeddings / speaker-similarity metrics
- Fuzzing / prompt mutation
- Authentication, accounts, comments, dark mode, complex charts
- Real-time streaming metrics (keep total latency only)

### 3.5 Demo narrative (60 s, record last)

1. 0–5 s: "Sarvam says Bulbul v4 Pro is expressive. We tested whether it actually is — with 60 lines, 3 languages, 6 torture categories and 40 real listeners."
2. 5–20 s: Play one A/B pair. Click "A" → leaderboard row moves. Show the per-use-case board where v4 Pro **loses** (e.g., long names in Tamil).
3. 20–35 s: Worst clip: play a line with an Indian name/₹ number that comes out wrong; show round-trip WER + what 105B thinks went wrong + the suggested fix.
4. 35–50 s: Conversation torture: a 4-turn dialogue with an emotion switch; show the "two voices talking" clip.
5. 50–60 s: Bug card with reproducible ID and "pasted into Sarvam feedback form #1/#2". Closing line: "Full scoreboard, methodology and 18 fixable bugs live at …"

---

## 4. Eval design — what we measure about Bulbul v4 Pro

> Rule: every number on the site must have a definition, a sample size, and an uncertainty range. No unsupported claims.

### 4.1 Corpus schema (`corpus/prompts.yaml`)

```yaml
- id: NUM-001
  category: numbers-money
  language: hi-IN          # ISO code
  use_case: billing        # billing | support | news | appointment | general
  text: "आपका ₹2,549 का बिल 15 दिसंबर, 2026 तक जमा करें।"
  tags: [currency, date]
  difficulty: 2            # 1–3
  notes: "checks ₹ amount + date inside Hindi sentence"
```

**Categories (6) — 10 prompts each (60 total):**

| Category | What it stresses | Example |
|---|---|---|
| `code-mix` | Hinglish/Tanglish switching | "Bro, आज का payment ₹1,250 ho gaya, please confirm." |
| `names-places` | Indian proper nouns, unusual names | "Call Dr. Venkataraghavan at Shree Balaji Nursing Home, Coimbatore." |
| `numbers-money` | ₹, dates, OTP-like digit strings, percentages | "OTP 4 8 2 7 1 5, valid for 120 seconds." |
| `emotion` | angry / happy / whisper / shout / sad; emotion switch mid-line | "I said calm down! Why is this invoice still pending?" |
| `long-narration` | 2–3 sentence news/explainer, pacing, punctuation | 2–3 sentence paragraph |
| `conversation` | 2 speakers × 4 turns, interruptions, question→answer | `SPEAKER_1 … SPEAKER_2 …` |

Prompts are written once, reviewed by a second person (typos in the prompt invalidate the test). Keep the exact `text` used for synthesis and the exact target for WER.

### 4.2 Automated metrics (run per clip and per category)

**Normalization before comparison** (implement once, test on examples):
1. Unicode normalize (NFC); ₹ → `rupees`; Indic digits → ASCII.
2. Lowercase; strip punctuation; collapse whitespace.
3. Map common spelling variants for STT output only (e.g. `ok`/`okay`, `₹`/`rs`).

**Metrics:**

| Metric | Definition | Good threshold (heuristic) |
|---|---|---|
| `wer` | Word error rate of Saaras round-trip transcript vs normalized prompt: `(S + D + I) / N` | ≤ 0.05 typical; flag > 0.15 |
| `cer` | Character error rate (for Indic scripts where word segmentation is unreliable) | ≤ 0.08 |
| `numbers_ok` | Every number/₹/date token in the prompt appears in transcript (exact string after normalization) | must be true |
| `names_ok` | Every tagged proper noun appears (token-level) in transcript | must be true |
| `critical_token_acc` | Correct critical tokens (numbers + names + English words in code-mix) / total critical tokens | ≥ 0.95 |
| `tag_leak` | If prompt used an emotion/sound tag (e.g. `<whisper>`), is the tag word spoken? (transcript contains it) | false |
| `leading_silence_ms` | Silence before first voiced frame (ffmpeg silencedetect) | < 300 ms |
| `trailing_silence_ms` | Silence after last voiced frame | < 500 ms |
| `clipping_pct` | % samples at full scale / clipped | < 0.1 % |
| `duration_drift_pct` | `duration_ms / expected_ms(prompt)` vs the median of the same prompt across runs | flag > 25 % |
| `latency_ms` | Wall-clock synthesis request → audio received (record per run; median per category) | Report only |
| `score` | Composite 0–100: `100 × (0.40 · critical_token_acc + 0.30 · (1 − min(wer, 1)) + 0.30 · (1 − artifacts_penalty))` where `artifacts_penalty = min(1, leadingSilence_ms/1000 + clipping_pct/5 + duration_drift_pct/100)` | — |

> Always show all components next to the composite. Document the weights in `/methodology` so the ranking is auditable.

**Round-trip rule:** use the same Saaras model/language setting for all clips; set `language` from the prompt; if Saaras has auto-detect, log it. Save the raw transcript.

**Tag/emotion prompts:** if Bulbul v4 Pro supports emotion tags (verify in Discord guide), store tags in a separate field (`tags_used`) and test **both** tagged and untagged for the same line, so the fix is concrete ("untagged `<whisper>` line sounds calm; tagged `<whisper>` leaks word 'whisper'"). If tags aren't supported, fall back to plain expressive text and let human raters score emotion match.

### 4.3 Human evaluation protocol

**A. Blind pairwise preference (the Arena)**
- Each matchup = same prompt, two runs (model A vs B, or voice X vs Y), order randomized server-side, **model names hidden** until after the vote.
- Raters: recruit in Discord (target **8–15**), each does ≥ 15 pairs. Target **≥ 3 votes per pair**, **≥ 60 pairs** total.
- Vote: `A better`, `B better`, `Tie`, plus optional reason chips: `unclear_words`, `wrong_number_name`, `robotic`, `wrong_emotion`, `wrong_accent`, `pacing`, `other`.
- Ranking: **Bradley–Terry / Elo** fit from all pairwise outcomes, with **bootstrap 95% CI** (2,000 resamples, fixed seed `42`), computed separately per language and per use-case. Show "n votes" and CI next to every rank. Never show a rank without its n.
- Report **win rate** as a simple cross-check.
- Rater quality: attention check = insert 2 obvious gold pairs (one tinny/clipped clip vs a clean one) per session; if a rater fails both, drop their session. Log `rater_id` (anonymous) and session length.

**B. Single-clip MOS (stretch)**
- 1–5 naturalness, 1–5 intelligibility, 1–5 emotion match (only for emotion prompts).
- ≥ 3 raters per clip on the 20 highest-priority clips; report mean ± 95 % CI.

**C. Agreement**
- Krippendorff's α (nominal for pairwise, ordinal for MOS). Report it. < 0.2 → show votes as raw distribution, claim less.

**D. Calibration**
- Before collecting real votes, 4 teammates each rate 5 pairs from a "golden" set where one clip was deliberately degraded (slowed / clipped / noise). If agreement is poor, rewrite the rubric text, not the data.

### 4.4 Conversation torture eval (our differentiator)

Test set: 8–10 dialogues × 4 turns, 2 distinct speakers per dialogue.

Measured:
- `turn_latency_ms` and `gap_ms` between turns
- `voice_consistency` — same speaker uses same voice across turns (parameter check, not acoustic)
- `emotion_transition` — e.g. turn 2 calm → turn 3 shout: human rater says "did the emotion change properly?" (yes/no)
- `round_trip_wer` per turn
- `overlap_handling` (stretch): manual scoring whether interruptions sound natural (if API supports timing control; otherwise cut)

Output: one "Conversation" tab on the scoreboard with 2–3 playable dialogues and a 0–1 "sounds like a real conversation" rating.

### 4.5 Bug card standard

Every card must be reproducible by a stranger in < 1 minute.

```json
{
  "bug_id": "BUG-NUM-003-tamil-v4pro-v1",
  "title": "₹ amount read in wrong order when followed by date (Tamil, female voice)",
  "severity": "P1",
  "category": "numbers-money",
  "language": "ta-IN",
  "prompt": "உங்கள் ₹2,549 கட்டணம் 15 டிசம்பர் 2026 க்குள் செலுத்தவும்.",
  "model": "bulbul-v4-pro (confirm id from Discord)",
  "voice": "…",
  "expected": "₹2,549 read as 'two thousand five hundred forty-nine rupees'",
  "actual": "transcript: '₹2549' → 'twenty five forty nine' (Saaras round-trip)",
  "evidence": ["run_abc123", "clips/BUG-NUM-003-tamil-v4pro-v1.wav"],
  "repro": "python -m harness.run --prompt NUM-003 --lang ta-IN --voice …",
  "suggested_fix": "normalize currency spans before TTS or add a spoken-form hint …",
  "found_by": "auto-eval + human listen"
}
```

**Severity:** P0 = wrong meaning/money/number/name in a common sentence; P1 = clearly wrong pronunciation or emotion; P2 = minor pacing/quality.
**Sources of bugs:** `numbers_ok=false` or `names_ok=false` or `wer > 0.15` or `tag_leak=true` or human "wrong number/name" vote or lowest Elo prompts. Keep the top 10–15 in the site + the full JSON export.

### 4.6 Testing our own eval (so the numbers are trustworthy)

- **Golden clips:** 6 hand-made/known clips (3 good, 3 deliberately bad: clipped, slowed, wrong-word) with expected pass/fail — unit tests assert the metric code flags them correctly.
- **Normalizer tests:** at least 10 tricky strings (₹ vs rs, Devanagari digits, OTP digit groups, Hinglish) with expected normalized output.
- **Reproducibility:** fixed seed for bootstrap; a `make eval` runs offline against cached clips and produces the same numbers.
- **Determinism note:** TTS output may vary run to run — don't claim a 0.1 WER difference as real; use categories and CIs.

### 4.7 Definition of Done (acceptance criteria for the deliverable)

- [ ] `GET /` renders leaderboard with ≥ 1 language tab, Elo ± CI, n votes
- [ ] ≥ 120 rated pairs by ≥ 6 distinct raters (or ≥ 60 pairs if time is short — state the n honestly)
- [x] All 108 prompts synthesized on 2 models (216 clips); auto-eval on every run
- [ ] ≥ 10 bug cards exportable as JSON + Markdown; 2 submitted via Tally feedback form
- [ ] `/methodology` explains every metric and linkage to code
- [ ] 1 conversation dialogue playable with per-turn audio
- [ ] 60–90 s demo video, README with local setup (`make run`), deployed URL
- [ ] 3 product signatures visible in code (`bulbul`, `saaras`, `sarvam-105b`) → scanner verifies Bulbul, Saaras, Sarvam 105B
- [ ] 5 distinct commit days, 2 tagged posts, update form resubmitted to `shipped`, main track **Beta Testers** picked at final submission

---

## 5. Architecture

### 5.1 High-level

```mermaid
flowchart LR
  subgraph Offline["Offline pipeline (Bun CLI: packages/harness)"]
    C[corpus/prompts.json] --> R[harness run]
    R -->|"TTS: bulbul v4 Pro + baseline"| TTS[(Sarvam Bulbul API)]
    TTS --> A[data/clips/*.wav + run row]
    A --> S[Saaras round-trip STT]
    S --> M[metrics.ts: WER / critical tokens / artifacts]
    A --> F[ffprobe / signal checks]
    M --> DB[(SQLite via Drizzle, packages/db)]
    F --> DB
    M --> J[Sarvam 105B: explain + suggest fix]
    J --> B[data/reports/bug_cards.json / .md]
    B --> DB
  end
  subgraph Online["Online app (apps/web TanStack Router + apps/server Hono + tRPC)"]
    P[/arena: blind A-B vote/] --> V[votes]
    V --> E[packages/api: Bradley-Terry + bootstrap CI]
    E --> H[/: scoreboard/]
    DB --> H
    DB --> G[/bugs/]
    DB --> MTH[/methodology/]
    H --> U[deployed URL]
  end
  DB -.-> P
```

### 5.2 Stack (boring on purpose)

Scaffolded with **create-better-t-stack 3.49.7**:

| Layer | Choice | Why |
|---|---|---|
| Monorepo | **Bun workspaces** (apps/*, packages/*) | One install, one lockfile, fast scripts |
| Web | **TanStack Router + React 19 + Vite + Tailwind 4** (`apps/web`, port 3001) | File-based routes for `/`, `/arena`, `/bugs`, `/methodology`, `/studio` |
| Server | **Hono on Bun** (`apps/server`, port 3000) | Tiny REST/tRPC host; can also serve `/clips` and `/api/health` |
| API | **tRPC v11** (`packages/api`) | End-to-end types between web and server; no codegen |
| DB | **SQLite / LibSQL + Drizzle ORM** (`packages/db`, `local.db`) | Zero setup; drizzle-kit push; swap to Turso for deploy |
| Harness | **TypeScript on Bun** (`packages/harness`, to add) | Same language as the app; `bun run harness` |
| Env | **varlock** schemas in each package (`bun run env:generate`) | Typed env; secrets stay in `.env` (gitignored) |
| Deploy | Single Bun process / Docker (web build served by Hono) | Blank deploy config from better-t-stack; choose host later |

### 5.3 Components

```
apps/
  web/                # TanStack Router UI (routes: /, /arena, /bugs, /methodology, /studio)
  server/             # Hono app: /trpc/*, static /clips, /api/health
packages/
  api/                # tRPC routers: scoreboard, arena, bugs, runs, mos
  db/                 # Drizzle schema (src/schema/arena.ts) + LibSQL client
  harness/            # (to add) Sarvam clients, corpus loader, metrics, runner, elo, bugcards
  ui/                 # shared UI components
  config/             # shared tsconfig
corpus/
  prompts.json        # 108 prompts (6 categories × 3 languages × 6; add new ids to extend)
data/
  clips/              # WAV files (run_id.wav) — committed for deploy
  reports/            # bug_cards.json, bug_cards.md, results.csv
docs/
  BUILD_PLAN.md       # this plan
README.md
bts.jsonc             # better-t-stack metadata (keep for `create-better-t-stack add`)
```

### 5.4 Data model

```sql
CREATE TABLE models (
  model_id TEXT PRIMARY KEY,          -- e.g. bulbul-v4-pro (from Discord)
  display_name TEXT NOT NULL,
  is_baseline INTEGER DEFAULT 0,
  notes TEXT
);

CREATE TABLE prompts (
  prompt_id TEXT PRIMARY KEY,
  category TEXT NOT NULL,             -- code-mix | names-places | numbers-money | emotion | long-narration | conversation
  language TEXT NOT NULL,             -- hi-IN, en-IN, ta-IN ...
  use_case TEXT NOT NULL,             -- billing | support | news | appointment | general
  text TEXT NOT NULL,
  tags_json TEXT DEFAULT '[]',
  difficulty INTEGER DEFAULT 1,
  notes TEXT
);

CREATE TABLE runs (
  run_id TEXT PRIMARY KEY,            -- stable hash(prompt_id, model_id, voice_id, params)
  prompt_id TEXT REFERENCES prompts(prompt_id),
  model_id TEXT REFERENCES models(model_id),
  voice_id TEXT,
  params_json TEXT DEFAULT '{}',
  audio_path TEXT NOT NULL,
  latency_ms INTEGER,
  duration_ms INTEGER,
  created_at TEXT NOT NULL,
  status TEXT DEFAULT 'ok'            -- ok | error
);

CREATE TABLE auto_evals (
  run_id TEXT PRIMARY KEY REFERENCES runs(run_id),
  transcript TEXT,
  wer REAL, cer REAL,
  critical_token_acc REAL,
  numbers_ok INTEGER, names_ok INTEGER,
  tag_leak INTEGER,
  leading_silence_ms INTEGER,
  trailing_silence_ms INTEGER,
  clipping_pct REAL,
  duration_drift_pct REAL,
  score REAL,
  details_json TEXT                  -- per-token diffs, thresholds, params
);

CREATE TABLE votes (
  vote_id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL,
  rater_id TEXT NOT NULL,
  run_a TEXT NOT NULL,
  run_b TEXT NOT NULL,
  winner TEXT NOT NULL,              -- a | b | tie
  reason_tags TEXT DEFAULT '[]',
  presentation TEXT DEFAULT '{}',    -- order shown, session id, timestamp
  created_at TEXT NOT NULL,
  UNIQUE(prompt_id, rater_id, run_a, run_b)
);

CREATE TABLE mos_ratings (
  rating_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  rater_id TEXT NOT NULL,
  naturalness INTEGER, intelligibility INTEGER, emotion_match INTEGER,
  comment TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE bug_reports (
  bug_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,            -- P0 | P1 | P2
  category TEXT, language TEXT,
  prompt_id TEXT, run_id TEXT,
  expected TEXT, actual TEXT,
  suggested_fix TEXT,
  status TEXT DEFAULT 'open',
  created_at TEXT NOT NULL
);
```

### 5.5 API endpoints

**tRPC procedures (`packages/api/src/routers/*`):**

| Procedure | Type | Input | Returns |
|---|---|---|---|
| `scoreboard.board` | query | `{lang?, useCase?}` | `{rows:[{model, elo, ciLow, ciHigh, nVotes, winRate}], totals}` |
| `arena.nextPair` | query | `{sessionId}` | `{promptId, runA, runB, urls}` (order already randomized) |
| `arena.vote` | mutation | `{promptId, runA, runB, winner, reasonTags[], sessionId}` | `{ok, nextPair}` |
| `runs.byPrompt` | query | `{promptId}` | auto-eval summary + audio URLs |
| `bugs.list` | query | `{severity?}` | bug cards |
| `bugs.markdown` | query | — | markdown export for the feedback form |
| `mos.submit` | mutation | `{runId, naturalness, intelligibility, emotionMatch}` | `{ok}` |
| `healthCheck` | query | — | `"OK"` |

**Plain Hono routes (`apps/server`):** `GET /clips/:file` (static audio), `GET /api/health`, `GET /trpc/*`.

### 5.6 Runner pipeline & states

```
prompt → TTS(bulbul) → save wav → ffmpeg stats → Saaras STT → metrics → 105B judge
       → flag? → build bug card → DB upsert (idempotent by run_id)
```

- **Idempotent by `run_id = sha256(prompt_id|model|voice|params)[:12]`**; skip if clip + eval exist unless `--force`.
- **Retries:** 3× exponential backoff on 429/5xx; log latency only for successful first attempts.
- **Concurrency:** `Semaphore(4)` (TS async pool / `p-limit`) — stay under rate limits (confirm on Discord; assume low until known).
- **Caching:** never re-synthesize an existing clip; `--slice category=emotion,lang=hi-IN` for partial reruns.
- **Costs:** 108 prompts × 2 models × 1 voice = **216 clips** (~15 min of audio, ~1 min wall-clock at concurrency 5). Add voices only where it matters (one male + one female on selected prompts).
- **Most important failure mode to avoid:** losing old results when the corpus changes. Version the corpus: prompt `id` is immutable; adding a new prompt is a new id; report ties to corpus version.

### 5.7 Config & env

```
SARVAM_API_KEY=…              # Indus (indus.sarvam.ai/key-management)
BULBUL_MODEL_PRO=…            # exact id from Discord client guide
BULBUL_MODEL_BASELINE=…       # best public model on your account (e.g. Bulbul v4 Flash)
SAARAS_MODEL=…
SARVAM_105B_MODEL=sarvam-105b
DATABASE_URL=file:../../local.db  # apps/server/.env (better-t-stack default)
RATER_SALT=…                  # hash rater ids for privacy
```

varlock schema lives in `apps/server/.env.schema` (Sarvam vars are sensitive, required in prod, defaults for models). Run `bun run env:generate` after editing.

### 5.8 Deployment

- Build: `bun run build`; serve web build via Hono or host static + server (single Docker image: `bun apps/server/src/index.ts`)
- Static `data/clips/` committed (≈ 120 × ~100 KB = small)
- Put the live URL in the repo README + update form's "Live link"
- Smoke test after deploy: open `/`, `/arena` (submit one vote), `/api/health`, play 2 audios, `curl /trpc/healthCheck`.

---

## 6. Five-day plan (Dec 25–30)

| When | Do | Leave done | Points stage |
|---|---|---|---|
| **Dec 25 (today)** | Register Luma → join Discord → read Beta Testers client guide (model id, voices, tag syntax, limits) → get Indus key → create public repo + README stub → commit a script that calls Bulbul on 1 line | repo live, first clip, day-1 commit | Started (5) |
| **Dec 26** | Write 108 prompts (3 languages × 6 categories × 6), review typo check; build `packages/harness` runner + normalizer + WER/CER/critical tokens + WAV metrics; run all prompts on v4 Pro + baseline; first bug cards from flags | 216 clips + auto-eval table + 6 bug cards | Building (15) |
| **Dec 27** | Build `/arena` vote UI + `arena.vote` + Elo/bootstrap (tRPC); deploy; invite 8+ raters in Discord; start collecting votes; build `/` scoreboard page; write `/methodology` | live URL, leaderboard, votes flowing | Building→Shipped later |
| **Dec 28** | Reach ≥3 votes/pair; build `/bugs` page + JSON/MD export; conversation dialogues (4 turns), 105B explain/fix prompts; submit **feedback form #1**; post #1 on X/LinkedIn with A/B clip | bug cards + post #1 + kudos #1 | — |
| **Dec 29** | Stretch: branching audio drama `/studio` + "two Bulbul agents" clip; record 60–90 s demo video; finalize README + `make run`; submit **feedback form #2**; post #2; update form → `shipped` | shipped state, 2 posts, 2 kudos | Shipped (25) |
| **Dec 30** | Final submission via Discord (choose **Beta Testers** main track); last update form resubmit; verify live URL + video link work | submitted | — |

**Every day:** one commit minimum (distinct day counts). Don't batch all commits on Dec 29.

---

## 7. Leaderboard points checklist

| Points | Action | Status |
|---|---|---|
| 25 | Stage: started → building → shipped (resubmit update form each time) | ☐ |
| 30 | 3 verified products: `bulbul`, `saaras`, `sarvam-105b` appear in repo code and are called | ☐ |
| 15 | Commits on 5 distinct days | ☐ |
| 20 | 2 approved posts tagging @SarvamAI + @SarvamForDevs, added via site form | ☐ |
| 10 | 2 detailed feedback submissions via Tally | ☐ |
| — | Update form: registered email, repo URL, live link, demo video, product checkboxes (Bulbul, Saaras, Sarvam 105B) | ☐ |
| — | Final submission on Discord: main track = **Beta Testers** | ☐ |

---

## 8. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Bulbul v4 Pro access / model id unclear today | Ask in Discord channel immediately; build against `BULBUL_MODEL_PRO` env var; use best public Bulbul as baseline + fallback |
| Rate limits / slow TTS | Semaphore 4, cache by run_id, resumable slices; MVP is only ~120 clips |
| Too few human votes | Recruit 8–15 raters in Discord; ability to rate 5 pairs in 2 min; run ratings Dec 27–28; if starved, report with honest n and lower claim |
| Bug cards look like guesses | Require round-trip evidence + audio path + exact repro command; 105B only writes the explanation, metrics decide the flag |
| Corpus typos | 2-person review pass, immutable prompt ids, tests validate yaml |
| Copyright/voice misuse | Use catalog voices only (no cloning) for arena; cite sources in methodology |
| Live demo breaks | Clips committed to repo; voting is client→server simple; health endpoint + smoke test after deploy |

---

## 9. Open questions to resolve on Discord today

1. Exact **model id** for Bulbul v4 Pro and the **voice list** + voice descriptions.
2. Does v4 Pro take **emotion/sound tags** (syntax, which tags)? Any known quirks to test?
3. Rate limits / credit budget / whether v4 Pro access is per-participant or one key.
4. Where in the **final submission** do we pick the main track (form link / DM)?
5. Is a "creative app" in the track expected in addition to a harness, or is either enough? (Site says "or"; we do both halves if time.)
6. Confirm the **feedback form** accepts multiple submissions and whether bug-card links/IDs are useful in it.

---

## 10. Appendix

**A. Elo sanity check:** start every model at 1000; fit Bradley–Terry `P(i beats j) = σ(βi − βj)`; Elo = 1000 + 400·log10(exp(β)) (or report β directly and label "Bradley–Terry score"); bootstrap by resampling votes with replacement 2,000×, seed 42 → 2.5/97.5 percentiles. Show `Elo (95% CI) · n votes`.

**B. Vote dedupe:** one vote per `(prompt_id, rater, pair_order)`; present each rater each pair only once; store the order shown so you can check position bias.

**C. Sanity thresholds to flag a bug automatically:** `not numbers_ok` or `not names_ok` or `wer > 0.15` or `tag_leak` or `leading_silence_ms > 800` or `clipping_pct > 0.5` or `duration_drift_pct > 25`.

**D. Copy deck (for posts):**
- Post 1: "We made Bulbul v4 Pro sweat: 60 lines · 3 languages · 6 torture categories. Blind human votes, real Elo, 14 reproducible bugs. Live: <url> #BuildWithSarvam @SarvamAI @SarvamForDevs"
- Post 2: demo clip + "Here's where v4 Pro loses: ₹ amounts in Tamil, long Indian names, emotion switch mid-sentence. Bug cards: <url> #BuildWithSarvam …"

**E. References worth mirroring:** VoxClash TTS 2.0 (benchmarks.deccan.ai) for per-language/use-case boards; Cekura Voice Arena for "best by line" / reasons / "how we tested"; Devpost Voice Arena for auto-test→fix→re-test loop; proven winners: ElevenLabs Warsaw branching audiobook, ElevenLabs Worldwide gibberlink.
