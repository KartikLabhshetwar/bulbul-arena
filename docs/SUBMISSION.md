# Submission pack — Sarvam Year-End Hackathon (Beta Testers track)

Everything needed to submit, collect leaderboard points, and record the demo.

## Links

- Live site (Cloudflare Containers — single origin: web + API + clips): https://bulbul-arena.kartik-labhshetwar.workers.dev
  - First request after 10 min idle cold-starts the container (~10s); subsequent loads are fast. Votes survive restarts via Durable Object snapshot.
  - Deploy runbook: `docs/DEPLOYMENT.md`.
- Repository (public): https://github.com/KartikLabhshetwar/bulbul-arena
- Track to pick at final submission: **Beta Testers — Bulbul v4 Pro** (special track)
- Discord: https://discord.com/invite/5rAsykttcs

Local production run (single origin on :3000):

```bash
cd bulbul-arena
bun install
bun run --filter web build && bun run --filter server build
cd apps/server && PORT=3000 bun dist/index.mjs
# tunnel (optional):
ssh -o StrictHostKeyChecking=no -R 80:localhost:3000 nokey@localhost.run
```

## What is in the submission

- **108 prompts** (6 categories × 3 languages: hi-IN, en-IN, ta-IN × 6 each) → **216 clips** (Bulbul v4 Pro vs Bulbul v4 Flash), same voices and generation settings.
- **Auto evals**: Saaras v4 round-trip WER/CER, critical-token accuracy (amounts, dates, OTPs, names, Latin words in code-mix), WAV signal checks (leading/trailing silence, clipping, peak/RMS, duration drift, latency), composite score 0–100.
- **Blind Arena**: A/B clips with hidden model identities, optional reason tags, votes stored per rater; Bradley–Terry Elo on 1000-anchor with 300-resample bootstrap 95% CIs.
- **Bug cards**: **6 reproducible P0 cards** currently open (see below); facts computed deterministically, Saaras `verbatim` cross-check, 105B suggested fix.
- **Docs**: `docs/EVALS.md` (metrics + protocol), `docs/ARCHITECTURE.md` (system), `docs/BUILD_PLAN.md` (plan).
- **Products used in code (leaderboard verified products, max 3 × 10 pts)**:
  1. **Bulbul** — `bulbul:v4-pro`, `bulbul:v4-flash` (`packages/harness/src/config.ts`, runs in `local.db`)
  2. **Saaras** — `saaras:v4` STT, modes `auto`/`codemix`/`transcribe`/`verbatim` (`packages/harness/src/sarvam.ts`)
  3. **Sarvam 105B** — `sarvam-105b-conversations` judge for bug-card fixes (`packages/harness/src/bugcards.ts`)

## Current findings (use these for feedback + posts)

1. **Saaras v4 digit-mode bug (P0, round-trip / STT)** — card `BUG-eebd71362b35`
   - Prompt (ta-IN, code-mix): `Anna, இன்றைய payment ₹850 done ஆயிடுச்சு, please confirm பண்ணுங்க.`
   - `codemix`/`transcribe` transcript: `Anna, இன்றைய payment ₹250 done ஆயிடுச்சு...`
   - `verbatim` transcript: `அண்ணா இன்றைய பேமெண்ட் எண்ணூற்று ஐம்பது ருபீஸ்...` (850 read correctly).
   - The audio says **850**; Saaras digit mode writes **₹250**. Bulbul v4 Flash transcribed `850` correctly on the same prompt. Suggest checking Tamil spoken-number → digit conversion for `எண்ணூற்று ஐம்பது`.
2. **Bulbul v4 Flash TTS number misread (P0, TTS)** — card `BUG-2f0ad4d75ae7`
   - Prompt (en-IN): `The total is ₹12,480. Pay before 28 February 2027 to avoid a ₹350 late fee.`
   - Both `transcribe` and `verbatim` transcripts: `The total is twelve thousand four hundred and ninety rupees...`
   - Flash reads **12,480 as 12,490**; Bulbul v4 Pro reads it correctly (`twelve thousand four hundred and eighty`). Suggest checking number verbalisation for 5-digit amounts ending in `80`.
3. **Round-trip STT code-mix script changes (P0, STT, 4 cards)** — `CV-HI-003` and `CV-TA-006` (both models): Saaras `codemix` switches Hindi/Tamil loanwords to Latin (`बिल`→`bill`, `रेफरेंस नंबर`→`reference number`, `டாக்டர்`→`Doctor`, phone/name script), while `verbatim` keeps the spoken script. Labelled STT script/word, not TTS.
4. **Aggregate snapshot (108 prompts, 216 clips)** — auto score (0–100): Bulbul v4 Pro **96.7** vs v4 Flash **96.6**; mean round-trip WER 2.9% vs 3.6%, CER 1.1% vs 1.5%, critical-token accuracy 98.9% vs 99.5%. Human votes: 2 test votes so far (arena needs real listeners).

## Feedback form copy (2 submissions × 5 pts)

Open the Tally feedback form linked on the hackathon site and submit two separate entries:

**Entry 1 — Saaras v4 STT (digit-mode vs verbatim):**

> Product: Saaras v4 (`saaras:v4`)
> What I built: round-trip evaluation of Bulbul TTS across 108 prompts (hi/en/ta) using Saaras v4 with `mode=auto` (codemix/transcribe) and a `verbatim` cross-check.
> Bug: on ta-IN audio saying ₹850 (`எண்ணூற்று ஐம்பது`), `mode=codemix` and `mode=transcribe` return `₹250` while `mode=verbatim` returns `எண்ணூற்று ஐம்பது`. Reproduce with prompt id CM-TA-001 (clip BUG-eebd71362b35 in my repo). Expected `850` in the digit-mode transcript.
> Also: `keyterms` works only on `saaras:v4` but fails with 400 on `saaras:v3` (error is clear, good), and Tamil month words in prompts (`ஜனவரி`) come back as `January` in codemix — documenting the intended mode for mixed-script prompts would help. On CV-HI-003 / CV-TA-006, codemix switches spoken loanwords to Latin (`बिल`→`bill`, `டாக்டர்`→`Doctor`) while verbatim keeps the spoken script.
> Link: https://github.com/KartikLabhshetwar/bulbul-arena/blob/main/data/reports/bug_cards.md

**Entry 2 — Bulbul v4 Flash number misread:**

> Product: Bulbul v4 Flash (baseline in my round-trip eval; Bulbul v4 Pro read the same prompt correctly)
> Prompt: `The total is ₹12,480. Pay before 28 February 2027 to avoid a ₹350 late fee.` (NM-EN-002)
> Bug: both Saaras `transcribe` and `verbatim` hear `twelve thousand four hundred and ninety rupees` — i.e. the TTS reads **12,480** as **12,490**. `₹350` and the date are correct. Suggested fix: check number verbalisation for 5-digit amounts ending 80.
> Feedback on your evaluation tooling: `sarvam-105b` reasons by default and consumes a 700-token budget entirely in `reasoning_content` unless `reasoning_effort` is set or `sarvam-105b-conversations` is used; we use `sarvam-105b-conversations` for strict-JSON bug cards.
> Link: https://github.com/KartikLabhshetwar/bulbul-arena/blob/main/data/reports/bug_cards.md

## Social posts (2 approved posts × 10 pts; tag @SarvamAI and @SarvamForDevs)

Post via X/LinkedIn, then add each link with the site's "Add a social post" form. Suggested copy:

**Post 1 (X, attach a screenshot of the bug cards page):**

> We tried to break Sarvam's new Bulbul v4 Pro — in public.
> 108 hard prompts × 3 languages → 216 clips, blind A/B voting + Saaras round-trip evals + reproducible bug cards.
> Found a ₹850 → ₹250 Tamil STT bug and a ₹12,480 → 12,490 TTS misread.
> Live: https://bulbul-arena.kartik-labhshetwar.workers.dev
> Code: https://github.com/KartikLabhshetwar/bulbul-arena
> @SarvamAI @SarvamForDevs #BuildWithSarvam #SarvamAI

**Post 2 (X or LinkedIn, attach a screenshot of the dashboard):**

> Which Bulbul voice sounds better — v4 Pro or v4 Flash? Vote blind in the Bulbul Arena and watch the Elo update with 95% CIs.
> 6 categories, 3 Indian languages, code-mix, names, ₹ amounts, OTPs, emotion and two-speaker calls. Method + numbers are all reproducible.
> https://bulbul-arena.kartik-labhshetwar.workers.dev/arena
> Built for the Sarvam Year-End Hackathon — Beta Testers track.
> @SarvamAI @SarvamForDevs #BuildWithSarvam

## 60-second demo video script

| Time | Shot | Narration |
|---|---|---|
| 0–7s | Dashboard hero + stats (108/108 prompts, 216 clips, 6 bug cards) | "We tried to break Sarvam's newest voice, in public. 108 hard prompts across Hindi, English-India and Tamil, 216 clips, two models." |
| 7–18s | Scoreboard table + category/language tables | "Bulbul v4 Pro vs v4 Flash: auto scores, WER, CER, critical-token accuracy — and every category broken out." |
| 18–32s | Blind Arena: play A, play B, vote, reveal, Elo panel moves | "Listeners vote blind on the same sentence. Models are revealed after the vote. Votes become a Bradley–Terry Elo with bootstrap confidence intervals." |
| 32–46s | Bug cards page: scroll the 6 cards, expand the ₹850 and ₹12,480 ones and play a failing clip | "Every failure becomes a reproducible bug card. A verbatim re-transcription tells whether Bulbul or Saaras failed: we caught a Tamil ₹850→₹250 STT bug and a ₹12,480→12,490 TTS misread." |
| 46–60s | Methodology → repo README | "Metrics, thresholds and failures are documented and reproducible with one command. Repo and live link are in the post — go vote in the arena." |

## Leaderboard checklist (max 100 pts)

- [ ] **Progress stage (25)** — resubmit the update form now as *building*, again when deployed as *shipped* ("latest answers win"). Shipped requires README setup + working link/video (both present).
- [x] **3 verified products in code (30)** — Bulbul, Saaras, Sarvam 105B all called in `packages/harness`.
- [ ] **5 distinct commit days (15)** — commit on 5 distinct days (each 3 pts). Scaffold Dec 25 + work Dec 26 are in history; make one commit per remaining day and resubmit the form.
- [ ] **2 approved social posts (20)** — post both drafts above, tag both handles, submit links via the site form.
- [ ] **2 product feedback submissions (10)** — submit both Tally entries above.

## Final submission (shared on Discord before Dec 30)

- Main track: **Beta Testers — Bulbul v4 Pro** (only one track can win; this is the one).
- Repo: https://github.com/KartikLabhshetwar/bulbul-arena
- Live link: https://bulbul-arena.kartik-labhshetwar.workers.dev
- Demo video: record with the script above, include the live link.

> Note: the live URL is a Cloudflare Worker + Container deployed with `bun run deploy:cf` (Wrangler). It serves web + API + clips on one port and ships the SQLite snapshot (`local.db`); new arena votes are snapshotted into Durable Object storage after each vote and restored after cold starts. See `docs/DEPLOYMENT.md`.
