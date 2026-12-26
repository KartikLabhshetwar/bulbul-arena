# Bulbul Arena — Evaluation Specification

> This is the contract behind every number we publish for Bulbul v4 Pro.
> Implementation: [`packages/evals`](../packages/evals/src) · Runner: [`packages/harness`](../packages/harness/src) · Plan: [`BUILD_PLAN.md`](./BUILD_PLAN.md) §4

## 1. What we are evaluating (constructs & threats)

We want to know **where Bulbul v4 Pro breaks, how often, and whether it sounds better than the public baseline**.

| Construct | Operationalised as | Threat to validity |
|---|---|---|
| **Intelligibility** | Saaras v4 round-trip transcript vs prompt: WER, CER, critical-token accuracy | Round-trip measures TTS **+** STT; STT errors inflate WER. Mitigation: per-prompt STT mode (`auto`: `codemix` for code-mixed Indic prompts, `transcribe` for single-script), `keyterms`, currency/date canonicalisation, CER-corroborated WER flags, verbatim cross-check on bug cards |
| **Meaning preserved** | Numbers / ₹ amounts / dates / OTP / names all survive | Valid alternate readings (e.g. "two thousand…") count as errors — conservative, documented |
| **Code-mix fidelity** | Latin tokens inside Indic sentences survive | STT may transliterate; tested via `codemix` mode toggle (stretch) |
| **Expressiveness** | Emotion/tag tests: tag words not spoken; human emotion match; blind preference | Single-line text has no ground-truth audio; use relative comparisons + human raters |
| **Signal quality / timing** | Leading/trailing silence, clipping %, duration drift, latency | Thresholds are heuristics; treated as flags for human triage, not quality scores |
| **Preference** | Blind pairwise votes → Bradley–Terry Elo with bootstrap CI | Needs enough raters/votes; reported with n and CI; no rank without n |

**Golden rule:** every reported number carries its definition, its sample size `n`, and (for rankings) a 95% CI. No claims without evidence.

## 2. Corpus

File: `corpus/prompts.json` (schema in `BUILD_PLAN.md` §4.1). Seed: 18 prompts (6 categories × 3 languages: `hi-IN`, `en-IN`, `ta-IN`). Target before the full run: **60 prompts — 10 per category**, spread hi-IN 4 / en-IN 3 / ta-IN 3 per category.

| Category | Stresses | Critical tokens |
|---|---|---|
| `code-mix` | Hinglish / Tanglish, English tokens in Indic sentences | Latin tokens auto-extracted + ₹/numbers |
| `names-places` | Indian names, places, institutions | Explicit `critical` list per prompt (name tokens, substring-matched) |
| `numbers-money` | ₹ amounts, dates, OTP digit strings, percentages | Auto: `amount`, `number`, `otp`, `percent` |
| `emotion` | Angry / happy / whisper / shout / mid-line shift | Auto numbers; human emotion rating |
| `long-narration` | 2–3 sentence news, pacing, punctuation | Auto numbers |
| `conversation` | 2 speakers × 4 turns (`SPEAKER_1:` / `SPEAKER_2:` labels) | Labels stripped from the reference before WER; turns synthesized with alternating voices |

**Authoring rules:** prompt text is what TTS receives; ids are immutable (new text ⇒ new id); `critical` lists exact target terms (names); every prompt gets a second-person review before use; numbers/dates are spelled as they should be read in the prompt's script.

**Voice & generation settings held constant:** sample rate 22050 Hz, `enable_preprocessing: false`, `temperature 0.6`, `pace 1.0`, `pitch 0.0`, `loudness 1.0`; primary speaker fixed per language per model (`packages/harness/src/config.ts`).

## 3. Automatic evaluation

Run per clip by `evaluateTranscript()` + `analyzeWav()`; stored in `auto_evals`.

### 3.1 Normalization (applies to both prompt reference and transcript)

1. Unicode **NFC**, lowercase, strip zero-width/soft-hyphen characters.
2. Map Devanagari/Bengali/Gurmukhi/Gujarati/Odia/Tamil/Telugu/Kannada/Malayalam digits → ASCII (`toAsciiDigits`).
3. Currency: `₹`, `Rs`, `Rs.`, `INR`, `rupee(s)`, and spoken rupee words in supported languages (Hindi रुपये, Tamil ரூபீஸ்/ருபீஸ், …) → `rs`. `%` → `percent`. `p.m.`/`a.m.` → `pm`/`am`.
4. Remove thousands separators inside numbers, looping to handle Indian grouping (`2,54,900` → `254900`).
5. Spoken abbreviations: `Dr.` / `डॉ.` / `डॉक्टर` → `doctor`.
6. Everything that is not a letter (`\p{L}`), combining mark (`\p{M}`), digit (`\p{N}`), or space → space; collapse whitespace.
7. Number words → digits in English, Hindi and Tamil (`one hundred and twenty` → `120`, `twenty-eighth` → `28`, `twenty twenty-seven` → `2027`, `अठारह हज़ार सात सौ पचास` → `18750`, `எட்டு` → `8`). Runs of ≥4 single-digit tokens collapse into one number (`482715`), matching how ASR writes OTPs.
8. Month names in en/hi/ta are canonicalised to English (`जनवरी` / `ஜனவரி` → `january`) and dates reordered to month-then-day (`15 December 2026`, `December 15, 2026`, `15 ஜனவரி 2027` → `december 15 2026`, `january 15 2027`).
9. Lossy ASR conventions excluded from the **WER/CER token stream** (`canonicalTokens`): the spoken currency markers `rs`/`percent` are dropped (position before/after the number is a transcription convention); the digits are still scored through critical tokens. CER is computed on `canonicalTokens.join(" ")`.
10. Prompt-only transforms before WER: strip `<tag>` / `[TAG]` control markup (`stripControlTags`) and `SPEAKER_n:` labels (`stripSpeakerLabels`); speaker labels are also stripped before critical-token extraction so `SPEAKER_1` never yields a phantom critical `1`.

Reference tokens and graphemes are then compared with the transcript's.

### 3.2 Metrics

| Metric | Definition | Notes |
|---|---|---|
| `wer` | `min(1, (S + D + I) / N_ref)` from unit-cost Levenshtein on normalized **tokens** | Empty-ref edge cases: both empty 0, hyp-only 1 |
| `cer` | Same alignment on **grapheme clusters** (`Intl.Segmenter`), `min(1, dist / N_graphemes)` | Handles Indic combining marks |
| `criticalTokenAcc` | fraction of extracted critical tokens found in the transcript | `null` when prompt has none |
| `numbersOk` | all `amount + number + percent + otp` tokens found | `null` if none; P0 flag when false |
| `namesOk` | all explicit `name` tokens found | `null` if none; P0 flag when false |
| `tagLeak` | any `<tag>`/`[TAG]` word appears in transcript | `null` when no tags; P0 flag when true |

**Critical token extraction** (`extractCriticalTokens`): `otp` = ≥ 4 single digits separated by spaces (inner digits excluded from `number`); `amount` after `₹/Rs/INR`; `percent`; `number` = remaining digit runs (dates/times included); `name` = corpus `critical` terms; `latin` = English words ≥ 2 chars when language ≠ `en-IN`.

**Matching** (`matchCriticalTokens`): `amount/number/percent/latin` = exact normalized token or token subsequence; `otp` = digit-only substring match (spacing-free); `name` = substring if normalized length ≥ 4, else token equality (names can glue to postpositions in ASR output).

### 3.3 Audio signal metrics (`analyzeWav`)

Pure TypeScript WAV (16-bit PCM) parser + frame analysis — no ffmpeg dependency, unit-tested.

| Metric | Definition |
|---|---|
| `durationMs` | frames / sampleRate × 1000 (from samples, not header) |
| `leadingSilenceMs` / `trailingSilenceMs` | 10 ms frame RMS vs threshold **−40 dBFS**: time before first / after last voiced frame |
| `clippingPct` | % of mono samples with `|x|/32768 ≥ 0.999` |
| `peak`, `rmsDb`, `silenceRatioPct` | stored in `details_json` for triage |
| `latencyMs` | wall-clock TTS request → audio received (per turn summed for dialogues) |
| `durationDriftPct` | `|duration − median(prompt durations across runs)| / median × 100` — computed after all runs (`recalcDurationDrifts`) |

### 3.4 Composite score

```
intelligibility   = criticalTokenAcc ?? (1 − min(wer, 1))
artifactsPenalty  = min(1, leadingSilenceMs/1000 + clippingPct/5 + durationDriftPct/100)
score             = 100 × (0.40·intelligibility + 0.30·(1 − min(wer,1)) + 0.30·(1 − artifactsPenalty))
```

All components are stored (`details_json`, `auto_evals` columns); the score is a summary, never the only thing shown.

### 3.5 Failure flags & severity (`flagRun`)

| Flag | Trigger (default thresholds) | Severity |
|---|---|---|
| `wrong_number` | `numbersOk === false` | **P0** |
| `wrong_name` | `namesOk === false` | **P0** |
| `tag_leak` | `tagLeak === true` | **P0** |
| `high_wer` | `wer > 0.15` **and** `cer > 0.12` | **P0** |
| `mid_wer` | `wer > 0.08` **and** `cer > 0.08` (not already P0) | P1 |
| `leading_silence` | `leadingSilenceMs > 800` | P1 |
| `clipping` | `clippingPct > 0.5` | P1 |
| `duration_drift` | `durationDriftPct > 25` | P1 |

P0 = meaning broken (wrong number/name/tag spoken / badly wrong transcript). P1 = quality/timing issue. WER-based flags require CER corroboration because Indic word split/join differences inflate WER while leaving character content nearly intact (e.g. `கோயம்புத்தூரில் இருந்து` vs `கோயம்புத்தூரிலிருந்து`: WER .22, CER .06); direct critical-token failures stay standalone P0. Thresholds are constants in `packages/evals/src/score.ts` (`DEFAULT_THRESHOLDS`) and are printed on `/methodology`.

### 3.6 Bug cards

Every flagged run becomes `BUG-<run_id>`. Card facts are computed, never LLM-written: the title is built from the first flag plus the failed critical tokens from `details_json`, and actual = prompt, transcript, Saaras `verbatim` cross-check and an automated-checks line (flags, failed tokens, WER, CER). Saaras 105B writes only the suggested fix as strict JSON; if the call fails a deterministic fallback is used. Before asking the judge, the harness re-transcribes the clip with Saaras `mode=verbatim` (keeps spoken numbers as words) so a reader can tell TTS misreads from STT digit/script formatting bugs. Current 108-prompt / 216-clip corpus yields **6 open P0 cards**: (1) a `₹850` Tanglish prompt where the verbatim transcript said `எண்ணூற்று ஐம்பது` (850) but digit mode returns `₹250` (CM-TA-001, Bulbul v4 Pro; STT bug); (2) Bulbul v4 Flash reads `₹12,480` as `twelve thousand four hundred and ninety` (12,490) in both transcript and verbatim (NM-EN-002; TTS bug; v4 Pro is correct); (3–6) `CV-HI-003` and `CV-TA-006` (both models) where Saaras `codemix` switches script/words on loanwords (`बिल`→`bill`, `रेफरेंस नंबर`→`reference number`, `டாக்டர்`→`Doctor`) — flagged as round-trip transcript differences and explicitly labelled STT script/word, not TTS. Fuzzy name matching (CER ≤ 0.30 per same-length token window) tolerates transliteration variants like `லட்சுமி` vs `லக்ஷ்மி`. Cards are a derived view of current evals (stale cards are pruned) and are exported to `data/reports/bug_cards.{json,md}`; the top cards go into the official feedback form.

### 3.7 Re-grading after eval-code changes

`bun run harness -- --regrade` recomputes every eval from the stored clip + transcript with the current normalization/score/flag code (no Sarvam TTS/STT calls), syncs corpus prompts into the DB, recalculates duration drift, rebuilds bug cards (105B judge + verbatim check only on flagged runs) and re-exports reports. Stored raw transcripts are never rewritten, so regrading is reproducible and auditable.

## 4. Human evaluation

### 4.1 Blind pairwise preference (the Arena)

- Matchup = same prompt, two runs (typically pro vs baseline), **A/B order randomized**, model labels hidden until after the vote.
- Vote: `a` / `b` / `tie` + optional reason chips: `unclear_words`, `wrong_number_name`, `robotic`, `wrong_emotion`, `wrong_accent`, `pacing`, `other`.
- Dedup: unique `(prompt_id, rater_id, run_a, run_b)`; store presented order + session id to check position bias.
- **Targets:** ≥ 60 matchups × ≥ 3 raters each (≈ 180 votes) from ≥ 6 distinct raters recruited in Discord; a rater can finish 15 pairs in ~5 min.
- Quality: 2 **gold pairs** per session (deliberately degraded clip vs clean) — a rater who misses both is dropped; 10% duplicate pairs to estimate intra-rater consistency.

### 4.2 Ranking: Bradley–Terry Elo (`packages/evals/src/elo.ts`)

- Model: `P(i beats j) = p_i / (p_i + p_j)`; fits via MM/Zermelo iterations on win counts (ties count ½; a 1e-3 pseudo-win keeps winless models finite); strengths renormalized to geometric mean 1 every step.
- **Elo display:** `1000 + 400·log10(p_i)` (mean ≈ 1000). Labels shown as "Elo (Bradley–Terry)".
- **Uncertainty:** bootstrap over votes, **2,000 resamples**, fixed **seed 42**, percentile **95% CI** (`ciLow`–`ciHigh`); deterministic for a seed.
- Presentation rules: always show `Elo · 95% CI · n votes`; never show a rank with n < 5; per-language and per-use-case boards are separate fits (scores not comparable across boards or languages).

### 4.3 MOS (stretch)

Single-clip 1–5 scales: naturalness, intelligibility, emotion match (emotion prompts only); ≥ 3 raters on the 20 highest-priority clips; report mean ± 95% CI.

### 4.4 Agreement (`packages/evals/src/agreement.ts`)

- Krippendorff's α: **nominal** for pairwise votes, **ordinal** for MOS. Missing values allowed; units with < 2 coders skipped.
- Interpretation: α ≥ 0.8 reliable; 0.667–0.8 tentative; < 0.667 → show raw distribution and claim less.

## 5. Stress tests (what makes this "torture")

| Test | Method | Status |
|---|---|---|
| **Conversation** | 4-turn dialogues with alternating catalog voices (primary/secondary), concatenated PCM; per-turn WER + human "sounds like a conversation?" score | Runner implemented; corpus has 18 dialogues (6 per language) |
| **Emotion / tag leak** | `<whisper>` / `[LAUGH]` prompts (placeholder for v4 Pro tag syntax); tag word must not be spoken; human forced-choice emotion match | Depends on tag syntax from Discord |
| **Repeat stability** | Re-synthesise 10 prompts × 3 generations; report variance of WER/score and pass rate (`--force`) | Planned |
| **Minimal pairs** | Counterfactuals differing by one number/name (₹2,549 vs ₹25,490, 15 vs 50, one name) to isolate substitution sensitivity | Planned (corpus v2) |
| **Adversarial text** | ALL CAPS, emoji, punctuation runs, very short (1 word), near 2,500 chars, URLs, `₹/%/×` | Planned (stretch) |
| **More languages** | Auto-eval only for other 7 Indic languages (`--lang` + targets); no human votes | Planned (stretch) |

## 6. Meta-evaluation — testing the evaluator itself

Implemented tests (`bun test`, 83 tests):

- **Normalizer:** Indic digits, ₹/Rs/INR/rupees, percent, lakh grouping, zero-width chars, control tags, speaker labels, grapheme clusters.
- **Distance:** identical / substitution / deletion / insertion alignments, WER & CER edge cases.
- **Critical tokens:** Hindi bill ₹2,549/15/2026; OTP spacing-free matching and inner-digit exclusion; Tanglish Latin extraction; Tamil name substring/inflection; missing-name detection; null groups.
- **Transcript eval:** perfect round trip → WER 0 / acc 1; missing amount; tag leak; conversation labels ignored.
- **Audio:** synthetic 440 Hz tones + silence windows (leading 200 ms, trailing 100 ms, peak ~0.5); clipping detection; all-silence clip; stereo mixdown; WAV round-trip; concat + sample-rate mismatch.
- **Score & flags:** perfect 100 / worst 0 / null critical fallback / artifact penalty / severity mapping / configurable thresholds.
- **Statistics:** Bradley–Terry transitive order, ties, winless model finite, bootstrap CI brackets point estimate, deterministic per seed, tie-only → 1000; Krippendorff α perfect agreement = 1, binary perfect disagreement = −0.75, missing values ignored.
- **Harness:** arg parsing, env/voice JSON, DB URL resolution, `runId` determinism, judge JSON parsing, CSV/markdown escaping, **Sarvam client against mocked fetch** (request body, base64 decode, multipart + keyterms, error paths).

**Live sanity checks:** dry-run plan → 1 prompt on baseline → inspect clip + `auto_evals` row + CSV → scale to slice. Golden degraded clips (noise/clip/speed) are planned for a UI demo of metric sensitivity.

## 7. Reporting policy

1. Every number on `/` has a tooltip definition matching §3 and a link to `/methodology`.
2. Every Elo row shows `95% CI` and `n votes`; per-language/use-case boards never share an axis.
3. WER is labelled **"round-trip WER (Saaras v4)"** — not "TTS accuracy".
4. Bug cards always include the exact prompt, transcript and model/voice; severity uses §3.5.
5. No claim of superiority without non-overlapping CIs or a stated "inconclusive".

## 8. Commands

```bash
bun test                                   # 83 unit/mocked tests
bun run check-types                        # monorepo type check
bun run db:push                            # apply schema to local.db
bun run harness -- --dry-run --limit 3     # plan only
bun run harness -- --model baseline --limit 2   # live smoke (needs SARVAM_API_KEY)
bun run harness                            # full corpus × both models
bun run harness -- --report                # rebuild data/reports/* from DB
```

## 9. References

- VoxClash TTS 2.0 — Deccan Benchmarks (per-language, per-use-case boards, blind pairwise)
- Cekura Voice Arena (best-by-line, listener reasons, "how we tested")
- Devpost **Voice Arena** (auto-test → detect → fix → re-test loop)
- Bradley & Terry (1952); Zermelo majorization; bootstrap percentile CIs
- Krippendorff's alpha (nominal/ordinal) — coincidence-matrix formulation
- Sarvam docs (Dec 25 2026): TTS `/text-to-speech`, STT `/speech-to-text` (Saaras v4, `keyterms`), Chat `/v2/chat/completions` (Sarvam 105B)
