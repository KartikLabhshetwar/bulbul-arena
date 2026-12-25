import { describe, expect, test } from "bun:test";

import { parseArgs } from "./args";

describe("parseArgs", () => {
  test("defaults to both models, no filters", () => {
    const a = parseArgs([]);
    expect(a.models).toEqual(["pro", "baseline"]);
    expect(a.languages).toBeNull();
    expect(a.categories).toBeNull();
    expect(a.limit).toBeNull();
    expect(a.force).toBe(false);
    expect(a.dryRun).toBe(false);
    expect(a.help).toBe(false);
  });

  test("parses slices, flags and repeated voice overrides", () => {
    const a = parseArgs([
      "--model", "pro",
      "--lang", "hi-IN,ta-IN",
      "--category", "emotion,numbers-money",
      "--limit", "5",
      "--force",
      "--dry-run",
      "--no-judge",
      "--voice", "hi-IN=shubh_hi_ecomm",
      "--voice", "ta-IN=some_ta_voice",
    ]);
    expect(a.models).toEqual(["pro"]);
    expect(a.languages).toEqual(["hi-IN", "ta-IN"]);
    expect(a.categories).toEqual(["emotion", "numbers-money"]);
    expect(a.limit).toBe(5);
    expect(a.force).toBe(true);
    expect(a.dryRun).toBe(true);
    expect(a.noJudge).toBe(true);
    expect(a.voiceOverrides).toEqual({ "hi-IN": "shubh_hi_ecomm", "ta-IN": "some_ta_voice" });
  });

  test("--model all selects both; --report and --help work", () => {
    expect(parseArgs(["--model", "all"]).models).toEqual(["pro", "baseline"]);
    expect(parseArgs(["--report"]).reportOnly).toBe(true);
    expect(parseArgs(["--help"]).help).toBe(true);
  });

  test("rejects invalid input", () => {
    expect(() => parseArgs(["--model", "gpt"])).toThrow();
    expect(() => parseArgs(["--limit", "zero"])).toThrow();
    expect(() => parseArgs(["--lang"])).toThrow();
    expect(() => parseArgs(["--voice", "hi-IN"])).toThrow();
    expect(() => parseArgs(["--wat"])).toThrow();
  });
});
