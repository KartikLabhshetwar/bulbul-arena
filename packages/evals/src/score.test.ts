import { describe, expect, test } from "bun:test";

import {
  compositeScore,
  DEFAULT_THRESHOLDS,
  durationDriftPct,
  flagRun,
} from "./score";

describe("compositeScore", () => {
  test("perfect clip scores 100", () => {
    const s = compositeScore({ criticalTokenAcc: 1, wer: 0, leadingSilenceMs: 0, clippingPct: 0 });
    expect(s.score).toBe(100);
    expect(s.artifactsPenalty).toBe(0);
  });

  test("worst clip scores 0", () => {
    const s = compositeScore({
      criticalTokenAcc: 0,
      wer: 1,
      leadingSilenceMs: 1000,
      clippingPct: 5,
      durationDriftPct: 100,
    });
    expect(s.score).toBe(0);
    expect(s.artifactsPenalty).toBe(1);
  });

  test("null criticalTokenAcc falls back to 1 - WER", () => {
    const withNull = compositeScore({ criticalTokenAcc: null, wer: 0.2, leadingSilenceMs: 0, clippingPct: 0 });
    expect(withNull.intelligibility).toBeCloseTo(0.8, 5);
    expect(withNull.score).toBeCloseTo(100 * (0.4 * 0.8 + 0.3 * 0.8 + 0.3), 5);
  });

  test("artifacts are penalised", () => {
    const clean = compositeScore({ criticalTokenAcc: 1, wer: 0, leadingSilenceMs: 0, clippingPct: 0 });
    const late = compositeScore({ criticalTokenAcc: 1, wer: 0, leadingSilenceMs: 500, clippingPct: 0 });
    expect(late.score).toBeLessThan(clean.score);
    expect(late.score).toBeCloseTo(100 * (0.7 + 0.3 * 0.5), 5);
  });
});

describe("flagRun", () => {
  const clean = { numbersOk: true, namesOk: true, tagLeak: false, wer: 0.01, cer: 0.01, leadingSilenceMs: 100, clippingPct: 0 };

  test("clean run has no flags", () => {
    expect(flagRun(clean)).toEqual({ flags: [], severity: null });
  });

  test("wrong number/name/tag leak are P0", () => {
    expect(flagRun({ ...clean, numbersOk: false }).severity).toBe("P0");
    expect(flagRun({ ...clean, namesOk: false }).flags).toContain("wrong_name");
    expect(flagRun({ ...clean, tagLeak: true }).severity).toBe("P0");
  });

  test("high WER is P0, medium WER is P1", () => {
    const high = flagRun({ ...clean, wer: 0.2, cer: 0.2 });
    expect(high.severity).toBe("P0");
    expect(high.flags).toContain("high_wer");
    const mid = flagRun({ ...clean, wer: 0.1, cer: 0.1 });
    expect(mid.severity).toBe("P1");
    expect(mid.flags).toContain("mid_wer");
  });

  test("high WER without CER corroboration is not flagged (Indic word split/join artifacts)", () => {
    const r = flagRun({ ...clean, wer: 0.22, cer: 0.06 });
    expect(r.flags).toEqual([]);
    expect(r.severity).toBeNull();
  });

  test("artifacts are P1", () => {
    expect(flagRun({ ...clean, leadingSilenceMs: 900 }).severity).toBe("P1");
    expect(flagRun({ ...clean, clippingPct: 1 }).flags).toContain("clipping");
    expect(flagRun({ ...clean, durationDriftPct: 30 }).flags).toContain("duration_drift");
  });

  test("thresholds are configurable", () => {
    expect(flagRun({ ...clean, wer: 0.1, cer: 0.1 }, { ...DEFAULT_THRESHOLDS, werHigh: 0.2 }).flags).toEqual([]);
  });
});

describe("durationDriftPct", () => {
  test("symmetric percent drift vs median", () => {
    expect(durationDriftPct(1100, 1000)).toBeCloseTo(10, 5);
    expect(durationDriftPct(900, 1000)).toBeCloseTo(10, 5);
    expect(durationDriftPct(1000, 1000)).toBe(0);
    expect(durationDriftPct(1000, 0)).toBeNull();
  });
});
