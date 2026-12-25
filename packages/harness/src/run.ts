import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";

import {
  autoEvals,
  bugReports,
  models as modelsTable,
  prompts as promptsTable,
  runs as runsTable,
  type Database,
} from "@bulbul-arena/db";
import {
  analyzeWav,
  compositeScore,
  concatWavs,
  durationDriftPct,
  evaluateTranscript,
  extractCriticalTokens,
  parseDialogue,
  stripControlTags,
  stripSpeakerLabels,
} from "@bulbul-arena/evals";

import type { RunArgs } from "./args";
import { buildBugCards } from "./bugcards";
import {
  CLIPS_DIR,
  CORPUS_PATH,
  REPO_ROOT,
  type HarnessConfig,
  type ModelKey,
  type SttMode,
  type VoicePair,
} from "./config";
import { exportReports } from "./reports";
import { synthesizeSpeech, transcribeSpeech } from "./sarvam";

export interface CorpusPrompt {
  id: string;
  category: string;
  language: string;
  useCase: string;
  text: string;
  tags?: string[];
  critical?: string[];
  difficulty?: number;
  notes?: string;
}

export function loadCorpus(file = CORPUS_PATH): CorpusPrompt[] {
  const raw = JSON.parse(readFileSync(file, "utf8")) as { prompts?: CorpusPrompt[] };
  if (!Array.isArray(raw.prompts) || raw.prompts.length === 0) {
    throw new Error(`Corpus has no prompts: ${file}`);
  }
  return raw.prompts;
}

/** Upsert the corpus prompts into the DB so prompt edits apply to runs and regrades. */
export async function syncPrompts(db: Database, corpus: CorpusPrompt[]): Promise<number> {
  for (const p of corpus) {
    const values = {
      promptId: p.id,
      category: p.category,
      language: p.language,
      useCase: p.useCase,
      text: p.text,
      tagsJson: JSON.stringify(p.tags ?? []),
      criticalJson: JSON.stringify(p.critical ?? []),
      difficulty: p.difficulty ?? 1,
      notes: p.notes ?? null,
    };
    await db
      .insert(promptsTable)
      .values(values)
      .onConflictDoUpdate({ target: promptsTable.promptId, set: values });
  }
  return corpus.length;
}

export interface SynthesisParams {
  speechSampleRate: number;
  temperature: number;
  pace: number;
  pitch: number;
  loudness: number;
  enablePreprocessing: boolean;
  secondaryVoice?: string;
}

export function runIdFor(
  promptId: string,
  modelId: string,
  primaryVoice: string,
  params: SynthesisParams,
): string {
  const paramsJson = JSON.stringify(params);
  return createHash("sha256")
    .update([promptId, modelId, primaryVoice, paramsJson].join("|"))
    .digest("hex")
    .slice(0, 12);
}

/**
 * Pick the Saaras output mode for one prompt so the transcript script matches the prompt script:
 *  - English-India prompts -> transcribe
 *  - Indic prompts that use Latin words (Hinglish/Tanglish) -> codemix
 *  - pure native-script prompts -> transcribe
 */
export function resolveSttMode(
  configured: SttMode,
  language: string,
  promptText: string,
): Exclude<SttMode, "auto"> {
  if (configured !== "auto") return configured;
  if (/^en\b/i.test(language)) return "transcribe";
  const text = stripSpeakerLabels(stripControlTags(promptText));
  return /[A-Za-z]{2,}/.test(text) ? "codemix" : "transcribe";
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

interface Job {
  prompt: CorpusPrompt;
  modelKey: ModelKey;
  primary: string;
  secondary?: string;
  runId: string;
  params: SynthesisParams;
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

function voicePairFor(cfg: HarnessConfig, modelKey: ModelKey, language: string, args: RunArgs): VoicePair {
  const base = cfg.models[modelKey].voices[language] ?? {};
  return {
    primary: args.voiceOverrides[language] ?? base.primary,
    secondary: base.secondary,
  };
}

export interface RunSummary {
  planned: number;
  ran: number;
  skipped: number;
  failed: number;
}

export async function runHarness(
  cfg: HarnessConfig,
  args: RunArgs,
  db: Database,
  log: (line: string) => void = console.log,
): Promise<RunSummary> {
  if (!args.dryRun && !cfg.apiKey) {
    throw new Error("SARVAM_API_KEY is missing. Put your Indus key in apps/server/.env and rerun.");
  }
  mkdirSync(CLIPS_DIR, { recursive: true });

  const corpus = loadCorpus();
  const selected = corpus
    .filter(
      (p) =>
        (!args.languages || args.languages.includes(p.language)) &&
        (!args.categories || args.categories.includes(p.category)),
    )
    .slice(0, args.limit ?? undefined);

  if (selected.length === 0) {
    throw new Error("No prompts matched the slice. Check --lang / --category against corpus/prompts.json.");
  }

  if (!args.dryRun) {
    await syncPrompts(db, corpus);
    for (const key of args.models) {
      const model = cfg.models[key];
      await db
        .insert(modelsTable)
        .values({
          modelId: model.modelId,
          displayName: model.displayName,
          isBaseline: model.isBaseline,
          notes: model.key === "pro" ? "Beta Testers track — Bulbul v4 Pro (early access)" : "Public baseline",
        })
        .onConflictDoNothing();
    }
  }

  const jobs: Job[] = [];
  for (const modelKey of args.models) {
    for (const prompt of selected) {
      const voices = voicePairFor(cfg, modelKey, prompt.language, args);
      const params: SynthesisParams = {
        speechSampleRate: cfg.speechSampleRate,
        temperature: 0.6,
        pace: 1.0,
        pitch: 0.0,
        loudness: 1.0,
        enablePreprocessing: false,
        ...(voices.secondary ? { secondaryVoice: voices.secondary } : {}),
      };
      const primary = voices.primary ?? "";
      jobs.push({
        prompt,
        modelKey,
        primary,
        secondary: voices.secondary,
        runId: runIdFor(prompt.id, cfg.models[modelKey].modelId, primary, params),
        params,
      });
    }
  }

  const modelIds = args.models.map((k) => cfg.models[k].modelId).join(" vs ");
  log(`Planned ${jobs.length} runs (${selected.length} prompts × ${args.models.length} models) — ${modelIds}`);
  if (args.dryRun) {
    for (const job of jobs) {
      log(
        `  dry: ${job.runId}  ${job.prompt.id}  ${job.prompt.category}  ${job.prompt.language}  ${cfg.models[job.modelKey].modelId}${job.primary ? ` / ${job.primary}` : ""}`,
      );
    }
    return { planned: jobs.length, ran: 0, skipped: 0, failed: 0 };
  }

  async function executeJob(job: Job): Promise<void> {
    const model = cfg.models[job.modelKey];
    const { prompt, params } = job;
    let audio: Uint8Array;
    let latencyMs: number;

    if (prompt.category === "conversation") {
      const turns = parseDialogue(prompt.text);
      if (turns.length === 0) throw new Error(`Conversation prompt ${prompt.id} has no parsable turns`);
      const clips: Uint8Array[] = [];
      let totalLatency = 0;
      for (const turn of turns) {
        const speaker = turn.speaker === "SPEAKER_2" ? (job.secondary ?? job.primary) : job.primary;
        const res = await synthesizeSpeech(
          { ...cfg },
          {
            text: turn.text,
            languageCode: prompt.language,
            model: model.modelId,
            speaker: speaker || undefined,
            speechSampleRate: params.speechSampleRate,
            temperature: params.temperature,
            pace: params.pace,
            pitch: params.pitch,
            loudness: params.loudness,
            enablePreprocessing: params.enablePreprocessing,
          },
        );
        clips.push(res.audio);
        totalLatency += res.latencyMs;
      }
      audio = concatWavs(clips).wav;
      latencyMs = totalLatency;
    } else {
      const res = await synthesizeSpeech(
        { ...cfg },
        {
          text: prompt.text,
          languageCode: prompt.language,
          model: model.modelId,
          speaker: job.primary || undefined,
          speechSampleRate: params.speechSampleRate,
          temperature: params.temperature,
          pace: params.pace,
          pitch: params.pitch,
          loudness: params.loudness,
          enablePreprocessing: params.enablePreprocessing,
        },
      );
      audio = res.audio;
      latencyMs = res.latencyMs;
    }

    const clipPath = path.join(CLIPS_DIR, `${job.runId}.wav`);
    writeFileSync(clipPath, audio);
    const audioStats = analyzeWav(audio);

    const keyterms = extractCriticalTokens({
      text: prompt.text,
      language: prompt.language,
      critical: prompt.critical ?? [],
    })
      .filter((t) => t.kind === "name" || t.kind === "latin")
      .map((t) => t.raw)
      .filter((t) => t.length > 0 && t.length <= 64)
      .slice(0, 50);

    const stt = await transcribeSpeech(cfg, {
      audio,
      model: cfg.sttModel,
      languageCode: prompt.language,
      mode: resolveSttMode(cfg.sttMode, prompt.language, prompt.text),
      ...(keyterms.length > 0 ? { keyterms } : {}),
    });

    const transcriptEval = evaluateTranscript({
      promptText: prompt.text,
      language: prompt.language,
      critical: prompt.critical ?? [],
      transcript: stt.transcript,
    });

    const scored = compositeScore({
      criticalTokenAcc: transcriptEval.criticalTokenAcc,
      wer: transcriptEval.wer,
      leadingSilenceMs: audioStats.leadingSilenceMs,
      clippingPct: audioStats.clippingPct,
    });

    const createdAt = new Date().toISOString();
    const paramsJson = JSON.stringify(job.params);
    const relClip = path.relative(REPO_ROOT, clipPath);
    const durationMs = Math.round(audioStats.durationMs);

    await db
      .insert(runsTable)
      .values({
        runId: job.runId,
        promptId: prompt.id,
        modelId: model.modelId,
        voiceId: job.primary || "(default)",
        paramsJson,
        audioPath: relClip,
        latencyMs,
        durationMs,
        createdAt,
        status: "ok",
      })
      .onConflictDoUpdate({
        target: runsTable.runId,
        set: {
          voiceId: job.primary || "(default)",
          paramsJson,
          audioPath: relClip,
          latencyMs,
          durationMs,
          createdAt,
          status: "ok",
        },
      });

    const evalValues = {
      transcript: stt.transcript,
      wer: transcriptEval.wer,
      cer: transcriptEval.cer,
      criticalTokenAcc: transcriptEval.criticalTokenAcc,
      numbersOk: transcriptEval.numbersOk,
      namesOk: transcriptEval.namesOk,
      tagLeak: transcriptEval.tagLeak,
      leadingSilenceMs: Math.round(audioStats.leadingSilenceMs),
      trailingSilenceMs: Math.round(audioStats.trailingSilenceMs),
      clippingPct: audioStats.clippingPct,
      durationDriftPct: null as number | null,
      score: scored.score,
      detailsJson: JSON.stringify({
        edits: transcriptEval.edits,
        criticalTokens: transcriptEval.criticalTokens,
        ops: transcriptEval.ops,
        audio: {
          peak: audioStats.peak,
          rmsDb: audioStats.rmsDb,
          silenceRatioPct: audioStats.silenceRatioPct,
        },
        sttLatencyMs: stt.latencyMs,
      }),
    };

    await db
      .insert(autoEvals)
      .values({ runId: job.runId, ...evalValues })
      .onConflictDoUpdate({ target: autoEvals.runId, set: evalValues });
  }

  let ran = 0;
  let skipped = 0;
  let failed = 0;

  const statuses = await mapPool(jobs, cfg.concurrency, async (job) => {
    try {
      const clipPath = path.join(CLIPS_DIR, `${job.runId}.wav`);
      const [existingRun] = await db
        .select()
        .from(runsTable)
        .where(eq(runsTable.runId, job.runId))
        .limit(1);
      if (!args.force && existingRun && existsSync(clipPath)) {
        const [existingEval] = await db
          .select()
          .from(autoEvals)
          .where(eq(autoEvals.runId, job.runId))
          .limit(1);
        if (existingEval) return "skipped" as const;
      }
      await executeJob(job);
      log(`  ✓ ${job.prompt.id} ${cfg.models[job.modelKey].modelId} → ${job.runId}`);
      return "ran" as const;
    } catch (err) {
      log(
        `  ✗ ${job.prompt.id} ${cfg.models[job.modelKey].modelId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return "failed" as const;
    }
  });
  for (const s of statuses) {
    if (s === "ran") ran++;
    else if (s === "skipped") skipped++;
    else failed++;
  }

  const driftCount = await recalcDurationDrifts(db);
  log(`Runs: ${ran} ran, ${skipped} skipped, ${failed} failed · drift updated on ${driftCount} evals`);

  // --force re-evaluated runs: rebuild bug cards from scratch so judge text matches new evals.
  if (args.force) await db.delete(bugReports);
  const bugResult = await buildBugCards(db, cfg, { useJudge: !args.noJudge, log });
  log(`Bug cards: ${bugResult.created} new (${bugResult.p0} P0, ${bugResult.p1} P1), ${bugResult.removed} removed`);

  const exported = await exportReports(db);
  log(`Reports → ${exported.resultsPath} · ${exported.bugJsonPath} · ${exported.bugMdPath}`);

  return { planned: jobs.length, ran, skipped, failed };
}

/**
 * Recompute every eval from the stored clip + transcript using the current normalization,
 * score and flag code. No Sarvam API calls — used after eval-code changes. Bug cards are
 * rebuilt from scratch so stale judge text never survives.
 */
export async function regradeAll(
  db: Database,
  cfg: HarnessConfig,
  useJudge: boolean,
): Promise<{ regraded: number; skipped: number; bugsCreated: number; bugsRemoved: number }> {
  await syncPrompts(db, loadCorpus());
  const [prompts, runs, evals] = await Promise.all([
    db.select().from(promptsTable),
    db.select().from(runsTable),
    db.select().from(autoEvals),
  ]);
  const promptById = new Map(prompts.map((p) => [p.promptId, p]));
  const evalByRun = new Map(evals.map((e) => [e.runId, e]));

  let regraded = 0;
  let skipped = 0;

  for (const run of runs) {
    const ev = evalByRun.get(run.runId);
    const prompt = promptById.get(run.promptId);
    if (!ev || !prompt) {
      skipped++;
      continue;
    }
    const clipPath = path.join(REPO_ROOT, run.audioPath ?? "");
    if (run.audioPath === null || !existsSync(clipPath)) {
      skipped++;
      continue;
    }
    const audioStats = analyzeWav(new Uint8Array(readFileSync(clipPath)));
    const transcriptEval = evaluateTranscript({
      promptText: prompt.text,
      language: prompt.language,
      critical: JSON.parse(prompt.criticalJson ?? "[]") as string[],
      transcript: ev.transcript ?? "",
    });
    const scored = compositeScore({
      criticalTokenAcc: transcriptEval.criticalTokenAcc,
      wer: transcriptEval.wer,
      leadingSilenceMs: audioStats.leadingSilenceMs,
      clippingPct: audioStats.clippingPct,
      durationDriftPct: ev.durationDriftPct,
    });
    let sttLatencyMs: number | undefined;
    try {
      const prev = JSON.parse(ev.detailsJson ?? "{}") as { sttLatencyMs?: number };
      sttLatencyMs = prev.sttLatencyMs;
    } catch {
      sttLatencyMs = undefined;
    }
    await db
      .update(autoEvals)
      .set({
        wer: transcriptEval.wer,
        cer: transcriptEval.cer,
        criticalTokenAcc: transcriptEval.criticalTokenAcc,
        numbersOk: transcriptEval.numbersOk,
        namesOk: transcriptEval.namesOk,
        tagLeak: transcriptEval.tagLeak,
        leadingSilenceMs: Math.round(audioStats.leadingSilenceMs),
        trailingSilenceMs: Math.round(audioStats.trailingSilenceMs),
        clippingPct: audioStats.clippingPct,
        score: scored.score,
        detailsJson: JSON.stringify({
          edits: transcriptEval.edits,
          criticalTokens: transcriptEval.criticalTokens,
          ops: transcriptEval.ops,
          audio: {
            peak: audioStats.peak,
            rmsDb: audioStats.rmsDb,
            silenceRatioPct: audioStats.silenceRatioPct,
          },
          ...(sttLatencyMs !== undefined ? { sttLatencyMs } : {}),
        }),
      })
      .where(eq(autoEvals.runId, run.runId));
    regraded++;
  }

  await recalcDurationDrifts(db);
  await db.delete(bugReports);
  const bugResult = await buildBugCards(db, cfg, { useJudge });
  return { regraded, skipped, bugsCreated: bugResult.created, bugsRemoved: bugResult.removed };
}

/** Median-duration drift per prompt + score recompute. Returns number of evals touched. */
export async function recalcDurationDrifts(db: Database): Promise<number> {
  const [allRuns, allEvals] = await Promise.all([
    db.select().from(runsTable),
    db.select().from(autoEvals),
  ]);
  const durationsByPrompt = new Map<string, number[]>();
  for (const run of allRuns) {
    if (run.durationMs === null) continue;
    const list = durationsByPrompt.get(run.promptId) ?? [];
    list.push(run.durationMs);
    durationsByPrompt.set(run.promptId, list);
  }
  const evalByRun = new Map(allEvals.map((e) => [e.runId, e]));

  let updated = 0;
  for (const run of allRuns) {
    const ev = evalByRun.get(run.runId);
    if (!ev || run.durationMs === null) continue;
    const med = median(durationsByPrompt.get(run.promptId) ?? []);
    const drift = med === null ? null : durationDriftPct(run.durationMs, med);
    const scored = compositeScore({
      criticalTokenAcc: ev.criticalTokenAcc,
      wer: ev.wer ?? 1,
      leadingSilenceMs: ev.leadingSilenceMs ?? 0,
      clippingPct: ev.clippingPct ?? 0,
      durationDriftPct: drift,
    });
    await db
      .update(autoEvals)
      .set({ durationDriftPct: drift, score: scored.score })
      .where(eq(autoEvals.runId, run.runId));
    updated++;
  }
  return updated;
}
