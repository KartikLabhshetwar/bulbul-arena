import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  autoEvals,
  bugReports,
  models as modelsTable,
  prompts as promptsTable,
  runs as runsTable,
  type BugReport,
  type Database,
  type Prompt,
} from "@bulbul-arena/db";

import { REPORTS_DIR } from "./config";

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface ResultRow {
  runId: string;
  promptId: string;
  category: string;
  language: string;
  useCase: string;
  model: string;
  voice: string;
  wer: number | null;
  cer: number | null;
  criticalTokenAcc: number | null;
  numbersOk: boolean | null;
  namesOk: boolean | null;
  tagLeak: boolean | null;
  leadingSilenceMs: number | null;
  clippingPct: number | null;
  durationDriftPct: number | null;
  score: number | null;
  latencyMs: number | null;
  durationMs: number | null;
  transcript: string | null;
}

export function resultsToCsv(rows: ResultRow[]): string {
  const header = [
    "run_id",
    "prompt_id",
    "category",
    "language",
    "use_case",
    "model",
    "voice",
    "wer",
    "cer",
    "critical_token_acc",
    "numbers_ok",
    "names_ok",
    "tag_leak",
    "leading_silence_ms",
    "clipping_pct",
    "duration_drift_pct",
    "score",
    "latency_ms",
    "duration_ms",
    "transcript",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.runId,
        r.promptId,
        r.category,
        r.language,
        r.useCase,
        r.model,
        r.voice,
        r.wer,
        r.cer,
        r.criticalTokenAcc,
        r.numbersOk,
        r.namesOk,
        r.tagLeak,
        r.leadingSilenceMs,
        r.clippingPct,
        r.durationDriftPct,
        r.score,
        r.latencyMs,
        r.durationMs,
        r.transcript,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function bugCardsToMarkdown(bugs: BugReport[], promptById: Map<string, Prompt>): string {
  if (bugs.length === 0) return "# Bug cards\n\nNo flagged runs yet.\n";
  const parts: string[] = ["# Bug cards — Bulbul v4 Pro evaluation", ""];
  for (const bug of bugs) {
    const prompt = bug.promptId ? promptById.get(bug.promptId) : undefined;
    parts.push(`## ${bug.bugId} · ${bug.severity} · ${bug.title}`);
    parts.push("");
    parts.push(`- **Language / category:** ${bug.language ?? "?"} / ${bug.category ?? "?"}`);
    parts.push(`- **Prompt:** \`${prompt?.text ?? bug.expected ?? ""}\``);
    parts.push(`- **Transcript / what happened:** ${(bug.actual ?? "").replace(/\n/g, " ")}`);
    parts.push(`- **Suggested fix:** ${bug.suggestedFix ?? ""}`);
    parts.push("");
  }
  return parts.join("\n");
}

export interface ExportResult {
  resultsPath: string;
  bugJsonPath: string;
  bugMdPath: string;
  rows: number;
  bugs: number;
}

export async function exportReports(db: Database): Promise<ExportResult> {
  mkdirSync(REPORTS_DIR, { recursive: true });
  const [prompts, runs, evals, models, bugs] = await Promise.all([
    db.select().from(promptsTable),
    db.select().from(runsTable),
    db.select().from(autoEvals),
    db.select().from(modelsTable),
    db.select().from(bugReports),
  ]);
  const promptById = new Map(prompts.map((p) => [p.promptId, p]));
  const modelById = new Map(models.map((m) => [m.modelId, m]));
  const evalByRun = new Map(evals.map((e) => [e.runId, e]));

  const rows: ResultRow[] = runs.map((run) => {
    const prompt = promptById.get(run.promptId);
    const ev = evalByRun.get(run.runId);
    const model = modelById.get(run.modelId);
    return {
      runId: run.runId,
      promptId: run.promptId,
      category: prompt?.category ?? "",
      language: prompt?.language ?? "",
      useCase: prompt?.useCase ?? "",
      model: model?.modelId ?? run.modelId,
      voice: run.voiceId,
      wer: ev?.wer ?? null,
      cer: ev?.cer ?? null,
      criticalTokenAcc: ev?.criticalTokenAcc ?? null,
      numbersOk: ev?.numbersOk ?? null,
      namesOk: ev?.namesOk ?? null,
      tagLeak: ev?.tagLeak ?? null,
      leadingSilenceMs: ev?.leadingSilenceMs ?? null,
      clippingPct: ev?.clippingPct ?? null,
      durationDriftPct: ev?.durationDriftPct ?? null,
      score: ev?.score ?? null,
      latencyMs: run.latencyMs,
      durationMs: run.durationMs,
      transcript: ev?.transcript ?? null,
    };
  });

  const resultsPath = path.join(REPORTS_DIR, "results.csv");
  const bugJsonPath = path.join(REPORTS_DIR, "bug_cards.json");
  const bugMdPath = path.join(REPORTS_DIR, "bug_cards.md");
  writeFileSync(resultsPath, resultsToCsv(rows));
  writeFileSync(bugJsonPath, `${JSON.stringify(bugs, null, 2)}\n`);
  writeFileSync(bugMdPath, bugCardsToMarkdown(bugs, promptById));

  return { resultsPath, bugJsonPath, bugMdPath, rows: rows.length, bugs: bugs.length };
}
