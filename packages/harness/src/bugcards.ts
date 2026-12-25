import {
  autoEvals,
  bugReports,
  prompts as promptsTable,
  runs as runsTable,
  type Database,
} from "@bulbul-arena/db";
import { DEFAULT_THRESHOLDS, flagRun, type FailureReason, type Severity } from "@bulbul-arena/evals";

import type { HarnessConfig } from "./config";
import { chatCompletion, type ChatMessage } from "./sarvam";

const SEVERITY_TITLES: Record<FailureReason, string> = {
  wrong_number: "Numbers / amounts misread",
  wrong_name: "Names or places mispronounced",
  tag_leak: "Control tag was spoken aloud",
  high_wer: "Transcript badly differs from prompt",
  mid_wer: "Noticeable transcription errors",
  leading_silence: "Long silence before speech starts",
  clipping: "Audio clipping",
  duration_drift: "Unusual clip duration",
};

export function buildJudgeMessages(input: {
  promptText: string;
  transcript: string;
  flags: FailureReason[];
  modelId: string;
  voice: string;
  language: string;
  wer: number;
  numbersOk: boolean | null;
  namesOk: boolean | null;
}): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        "You write concise, factual bug reports for a text-to-speech evaluation. " +
        "Return STRICT JSON only with keys: title (<=90 chars), explanation (<=220 chars), suggested_fix (<=220 chars). " +
        "Do not invent audio observations beyond the supplied metrics; say what the transcript shows.",
    },
    {
      role: "user",
      content: JSON.stringify({
        prompt: input.promptText,
        transcript: input.transcript,
        flags: input.flags,
        model: input.modelId,
        voice: input.voice,
        language: input.language,
        metrics: {
          wer: Number(input.wer.toFixed(3)),
          numbersOk: input.numbersOk,
          namesOk: input.namesOk,
        },
      }),
    },
  ];
}

export function parseJudgeJson(content: string): {
  title?: string;
  explanation?: string;
  suggestedFix?: string;
} {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return {};
  try {
    const obj = JSON.parse(content.slice(start, end + 1)) as Record<string, unknown>;
    const clean = (v: unknown, max: number) =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
    return {
      title: clean(obj.title, 120),
      explanation: clean(obj.explanation, 400),
      suggestedFix: clean(obj.suggested_fix ?? obj.suggestedFix, 400),
    };
  } catch {
    return {};
  }
}

export interface BugCardsResult {
  created: number;
  p0: number;
  p1: number;
}

export async function buildBugCards(
  db: Database,
  cfg: HarnessConfig,
  opts: { useJudge: boolean; log?: (line: string) => void },
): Promise<BugCardsResult> {
  const [prompts, runs, evals, existingBugs] = await Promise.all([
    db.select().from(promptsTable),
    db.select().from(runsTable),
    db.select().from(autoEvals),
    db.select().from(bugReports),
  ]);
  const promptById = new Map(prompts.map((p) => [p.promptId, p]));
  const runById = new Map(runs.map((r) => [r.runId, r]));
  const existingIds = new Set(existingBugs.map((b) => b.bugId));

  let created = 0;
  let p0 = 0;
  let p1 = 0;

  for (const ev of evals) {
    const run = runById.get(ev.runId);
    if (!run) continue;
    const prompt = promptById.get(run.promptId);
    if (!prompt) continue;
    const flags = flagRun(
      {
        numbersOk: ev.numbersOk,
        namesOk: ev.namesOk,
        tagLeak: ev.tagLeak,
        wer: ev.wer ?? 1,
        leadingSilenceMs: ev.leadingSilenceMs ?? 0,
        clippingPct: ev.clippingPct ?? 0,
        durationDriftPct: ev.durationDriftPct,
      },
      DEFAULT_THRESHOLDS,
    );
    if (!flags.severity) continue;

    const bugId = `BUG-${run.runId}`;
    if (existingIds.has(bugId)) continue;

    const transcript = ev.transcript ?? "";
    const firstFlag = flags.flags[0];
    let title = `${firstFlag ? SEVERITY_TITLES[firstFlag] : "Flagged TTS failure"} (${prompt.promptId})`;
    let explanation = "";
    let suggestedFix = "";

    if (opts.useJudge) {
      try {
        const { content } = await chatCompletion(cfg, {
          model: cfg.chatModel,
          messages: buildJudgeMessages({
            promptText: prompt.text,
            transcript,
            flags: flags.flags,
            modelId: run.modelId,
            voice: run.voiceId,
            language: prompt.language,
            wer: ev.wer ?? 1,
            numbersOk: ev.numbersOk,
            namesOk: ev.namesOk,
          }),
          temperature: 0.1,
          maxTokens: 700,
        });
        const parsed = parseJudgeJson(content);
        if (parsed.title) title = parsed.title;
        if (parsed.explanation) explanation = parsed.explanation;
        if (parsed.suggestedFix) suggestedFix = parsed.suggestedFix;
      } catch (err) {
        opts.log?.(`  judge failed for ${prompt.promptId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const severity: Severity = flags.severity;
    await db
      .insert(bugReports)
      .values({
        bugId,
        title,
        severity,
        category: prompt.category,
        language: prompt.language,
        promptId: prompt.promptId,
        runId: run.runId,
        expected: prompt.text,
        actual: `Transcript: ${transcript}${explanation ? `\n${explanation}` : ""}`,
        suggestedFix: suggestedFix || `Investigate ${flags.flags.join(", ")} on ${run.modelId} (voice: ${run.voiceId}).`,
        status: "open",
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing();

    created++;
    if (severity === "P0") p0++;
    else p1++;
  }

  return { created, p0, p1 };
}
