import { describe, expect, test } from "bun:test";

import { bootstrapLeaderboard, fitBradleyTerry, type PairOutcome } from "./elo";

const pair = (a: string, b: string, winner: "a" | "b" | "tie"): PairOutcome => ({
  modelA: a,
  modelB: b,
  winner,
});

function repeat(n: number, f: () => PairOutcome): PairOutcome[] {
  return Array.from({ length: n }, f);
}

describe("fitBradleyTerry", () => {
  test("ranks a strict transitive order correctly", () => {
    const outcomes = [
      ...repeat(9, () => pair("A", "B", "a")),
      ...repeat(1, () => pair("A", "B", "b")),
      ...repeat(9, () => pair("B", "C", "a")),
      ...repeat(1, () => pair("B", "C", "b")),
      ...repeat(9, () => pair("A", "C", "a")),
      ...repeat(1, () => pair("A", "C", "b")),
    ];
    const rows = fitBradleyTerry(outcomes);
    expect(rows.map((r) => r.model)).toEqual(["A", "B", "C"]);
    expect(rows[0]!.elo).toBeGreaterThan(rows[1]!.elo);
    expect(rows[1]!.elo).toBeGreaterThan(rows[2]!.elo);
    expect(rows[0]!.games).toBe(20);
    expect(rows[0]!.winRate).toBeCloseTo(0.9, 5);
  });

  test("ties pull ratings towards each other but keep them finite", () => {
    const outcomes = [...repeat(5, () => pair("A", "B", "tie")), ...repeat(1, () => pair("A", "B", "a"))];
    const rows = fitBradleyTerry(outcomes);
    expect(rows.length).toBe(2);
    const a = rows.find((r) => r.model === "A")!;
    const b = rows.find((r) => r.model === "B")!;
    expect(Number.isFinite(a.elo)).toBe(true);
    expect(a.elo).toBeGreaterThan(b.elo);
    expect(a.ties).toBe(5);
    expect(b.ties).toBe(5);
  });

  test("a totally winless model still gets a finite rating", () => {
    const outcomes = repeat(10, () => pair("A", "B", "a"));
    const rows = fitBradleyTerry(outcomes);
    expect(rows.length).toBe(2);
    for (const r of rows) expect(Number.isFinite(r.elo)).toBe(true);
    const a = rows.find((r) => r.model === "A")!;
    const b = rows.find((r) => r.model === "B")!;
    expect(a.elo).toBeGreaterThan(b.elo);
    expect(b.winRate).toBe(0);
  });

  test("empty input returns empty leaderboard", () => {
    expect(fitBradleyTerry([])).toEqual([]);
  });
});

describe("bootstrapLeaderboard", () => {
  const outcomes = [
    ...repeat(7, () => pair("pro", "flash", "a")),
    ...repeat(3, () => pair("pro", "flash", "b")),
    ...repeat(6, () => pair("flash", "v3", "a")),
    ...repeat(2, () => pair("flash", "v3", "b")),
    ...repeat(2, () => pair("pro", "v3", "tie")),
  ];

  test("CI brackets the point estimate and is deterministic for a seed", () => {
    const r1 = bootstrapLeaderboard(outcomes, { resamples: 300, seed: 7 });
    const r2 = bootstrapLeaderboard(outcomes, { resamples: 300, seed: 7 });
    expect(r1).toEqual(r2);
    for (const row of r1) {
      expect(row.ciLow).toBeLessThanOrEqual(row.elo);
      expect(row.ciHigh).toBeGreaterThanOrEqual(row.elo);
      expect(Number.isFinite(row.ciLow)).toBe(true);
      expect(Number.isFinite(row.ciHigh)).toBe(true);
    }
    expect(r1[0]!.model).toBe("pro");
  });

  test("different seeds change CI edges but not the point estimate", () => {
    const a = bootstrapLeaderboard(outcomes, { resamples: 100, seed: 1 });
    const b = bootstrapLeaderboard(outcomes, { resamples: 100, seed: 2 });
    expect(a.map((r) => r.elo)).toEqual(b.map((r) => r.elo));
  });

  test("perfect agreement gives tight CI and 1000 for a tie-only pair", () => {
    const ties = repeat(10, () => pair("A", "B", "tie"));
    const rows = bootstrapLeaderboard(ties, { resamples: 100, seed: 42 });
    for (const r of rows) {
      expect(r.elo).toBeCloseTo(1000, 0);
      expect(r.ciLow).toBeCloseTo(1000, 0);
      expect(r.ciHigh).toBeCloseTo(1000, 0);
    }
  });
});
