/** Composite score + standard failure flags. See docs/EVALS.md §2.5–2.6. */

export interface ScoreThresholds {
  /** P0 transcript flag when WER is above this AND CER is above cerFlag. */
  werFlag: number;
  /** P1 transcript flag when WER is above this AND CER is above cerHigh. */
  werHigh: number;
  /** CER corroboration required with a high WER (P0). */
  cerFlag: number;
  /** CER corroboration required with a medium WER (P1). */
  cerHigh: number;
  /** Flag leading silence above this (P1). */
  leadingSilenceMs: number;
  /** Flag clipping above this % (P1). */
  clippingPct: number;
  /** Flag duration drift above this % (P1). */
  durationDriftPct: number;
}

export const DEFAULT_THRESHOLDS: ScoreThresholds = {
  werFlag: 0.15,
  werHigh: 0.08,
  // WER alone over-flags Indic outputs (word joins/splits, date order): require CER too.
  cerFlag: 0.12,
  cerHigh: 0.08,
  leadingSilenceMs: 800,
  clippingPct: 0.5,
  durationDriftPct: 25,
};

export interface ScoreInput {
  criticalTokenAcc: number | null;
  wer: number;
  leadingSilenceMs: number;
  clippingPct: number;
  durationDriftPct?: number | null;
}

export interface ScoreBreakdown {
  score: number;
  intelligibility: number;
  werComponent: number;
  artifactsPenalty: number;
}

/**
 * score = 100 * (0.40 * intelligibility + 0.30 * (1 - WER) + 0.30 * (1 - artifactsPenalty))
 * intelligibility = criticalTokenAcc, or (1 - WER) when a prompt has no critical tokens.
 * artifactsPenalty = min(1, leadingSilenceMs/1000 + clippingPct/5 + durationDriftPct/100)
 */
export function compositeScore(input: ScoreInput): ScoreBreakdown {
  const intelligibility = input.criticalTokenAcc ?? 1 - Math.min(input.wer, 1);
  const werComponent = 1 - Math.min(input.wer, 1);
  const drift = input.durationDriftPct ?? 0;
  const rawPenalty = input.leadingSilenceMs / 1000 + input.clippingPct / 5 + drift / 100;
  const artifactsPenalty = Math.min(1, Math.max(0, rawPenalty));
  const score = 100 * (0.4 * intelligibility + 0.3 * werComponent + 0.3 * (1 - artifactsPenalty));
  return { score, intelligibility, werComponent, artifactsPenalty };
}

export type FailureReason =
  | "wrong_number"
  | "wrong_name"
  | "tag_leak"
  | "high_wer"
  | "mid_wer"
  | "leading_silence"
  | "clipping"
  | "duration_drift";

export type Severity = "P0" | "P1" | "P2";

export interface FlagInput {
  numbersOk: boolean | null;
  namesOk: boolean | null;
  tagLeak: boolean | null;
  wer: number;
  cer: number;
  leadingSilenceMs: number;
  clippingPct: number;
  durationDriftPct?: number | null;
}

export interface FlagResult {
  flags: FailureReason[];
  severity: Severity | null;
}

/** Deterministic bug flagging from metrics. Severity: P0 = meaning broken, P1 = quality/timing. */
export function flagRun(input: FlagInput, thresholds: ScoreThresholds = DEFAULT_THRESHOLDS): FlagResult {
  const flags: FailureReason[] = [];
  if (input.numbersOk === false) flags.push("wrong_number");
  if (input.namesOk === false) flags.push("wrong_name");
  if (input.tagLeak === true) flags.push("tag_leak");
  if (input.wer > thresholds.werFlag && input.cer > thresholds.cerFlag) flags.push("high_wer");
  else if (input.wer > thresholds.werHigh && input.cer > thresholds.cerHigh) flags.push("mid_wer");
  if (input.leadingSilenceMs > thresholds.leadingSilenceMs) flags.push("leading_silence");
  if (input.clippingPct > thresholds.clippingPct) flags.push("clipping");
  if ((input.durationDriftPct ?? 0) > thresholds.durationDriftPct) flags.push("duration_drift");

  const p0: FailureReason[] = ["wrong_number", "wrong_name", "tag_leak", "high_wer"];
  const severity: Severity | null =
    flags.length === 0 ? null : flags.some((f) => p0.includes(f)) ? "P0" : "P1";
  return { flags, severity };
}

/** Duration drift of one clip vs the median duration for the same prompt across runs. */
export function durationDriftPct(durationMs: number, medianMs: number): number | null {
  if (!Number.isFinite(medianMs) || medianMs <= 0) return null;
  return (Math.abs(durationMs - medianMs) / medianMs) * 100;
}
