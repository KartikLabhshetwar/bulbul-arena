import { describe, expect, test } from "bun:test";

import { alphaFromCoderMaps, krippendorffAlpha } from "./agreement";

describe("krippendorffAlpha (nominal)", () => {
  test("perfect agreement is 1", () => {
    const m = [
      ["a", "a"],
      ["b", "b"],
      ["a", "a"],
      ["b", "b"],
    ];
    expect(krippendorffAlpha(m, "nominal")).toBeCloseTo(1, 5);
  });

  test("binary perfect disagreement is -0.75", () => {
    const m = [
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
    ];
    expect(krippendorffAlpha(m, "nominal")).toBeCloseTo(-0.75, 5);
  });

  test("missing values are ignored", () => {
    const full = krippendorffAlpha(
      [
        ["a", "a", "a"],
        ["b", "b", "a"],
      ],
      "nominal",
    );
    const withNull = krippendorffAlpha(
      [
        ["a", "a", null],
        ["b", "b", null],
      ],
      "nominal",
    );
    expect(withNull).toBeCloseTo(1, 5);
    expect(Number.isFinite(full)).toBe(true);
  });

  test("single category returns 1 without dividing by zero", () => {
    expect(krippendorffAlpha([["x", "x"], ["x", "x"]], "nominal")).toBe(1);
  });
});

describe("krippendorffAlpha (ordinal)", () => {
  test("perfect ordinal agreement is 1", () => {
    const m = [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ];
    expect(krippendorffAlpha(m, "ordinal")).toBeCloseTo(1, 5);
  });

  test("ordinal stays in a sane range and differs from nominal on ordered data", () => {
    const m = [
      [1, 2],
      [2, 1],
      [3, 3],
      [4, 5],
      [5, 4],
    ];
    const ord = krippendorffAlpha(m, "ordinal");
    const nom = krippendorffAlpha(m, "nominal");
    expect(Number.isFinite(ord)).toBe(true);
    expect(ord).toBeLessThanOrEqual(1);
    expect(ord).toBeGreaterThanOrEqual(-1);
    expect(ord).not.toBeCloseTo(nom, 5);
  });
});

describe("alphaFromCoderMaps", () => {
  test("builds the matrix from per-coder answers", () => {
    const alpha = alphaFromCoderMaps(
      [
        { unitId: "u1", coderId: "c1", value: "a" },
        { unitId: "u1", coderId: "c2", value: "a" },
        { unitId: "u2", coderId: "c1", value: "b" },
        { unitId: "u2", coderId: "c2", value: "b" },
        { unitId: "u3", coderId: "c1", value: "b" },
      ],
      "nominal",
    );
    expect(alpha).toBeCloseTo(1, 5);
  });
});
