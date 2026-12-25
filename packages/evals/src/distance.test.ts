import { describe, expect, test } from "bun:test";

import { alignSequences, characterErrorRate, wordErrorRate } from "./distance";

describe("alignSequences", () => {
  test("identical sequences are all hits", () => {
    const r = alignSequences(["a", "b", "c"], ["a", "b", "c"]);
    expect(r.distance).toBe(0);
    expect(r.hits).toBe(3);
    expect(r.ops).toEqual(["equal", "equal", "equal"]);
  });

  test("substitution + insertion are counted and aligned", () => {
    const r = alignSequences(["a", "b", "c"], ["a", "x", "c", "d"]);
    expect(r.distance).toBe(2);
    expect(r.substitutions).toBe(1);
    expect(r.insertions).toBe(1);
    expect(r.deletions).toBe(0);
    expect(r.hits).toBe(2);
    expect(r.ops).toEqual(["equal", "sub", "equal", "ins"]);
  });

  test("deletion is counted", () => {
    const r = alignSequences(["a", "b", "c"], ["a", "c"]);
    expect(r.distance).toBe(1);
    expect(r.deletions).toBe(1);
    expect(r.ops).toEqual(["equal", "del", "equal"]);
  });
});

describe("wordErrorRate", () => {
  test("computes WER and clamps at 1", () => {
    expect(wordErrorRate(["a", "b", "c"], ["a", "x", "c", "d"]).wer).toBeCloseTo(2 / 3, 5);
    expect(wordErrorRate(["a"], []).wer).toBe(1);
    expect(wordErrorRate([], []).wer).toBe(0);
    expect(wordErrorRate([], ["a"]).wer).toBe(1);
  });
});

describe("characterErrorRate", () => {
  test("operates on graphemes", () => {
    expect(characterErrorRate(["c", "a", "t"], ["c", "u", "t"]).cer).toBeCloseTo(1 / 3, 5);
    expect(characterErrorRate(["ह", "ि"], ["ह", "ि"]).cer).toBe(0);
  });
});
