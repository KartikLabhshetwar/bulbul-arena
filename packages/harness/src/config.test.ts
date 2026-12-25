import { describe, expect, test } from "bun:test";

import { loadConfig, parseVoicesMap, resolveDatabaseUrl } from "./config";

describe("resolveDatabaseUrl", () => {
  test("relative file URL resolves to repo-root local.db", () => {
    expect(resolveDatabaseUrl("file:../../local.db", "/repo")).toBe("file:/repo/local.db");
    expect(resolveDatabaseUrl(undefined, "/repo")).toBe("file:/repo/local.db");
  });

  test("absolute file URLs and remote URLs pass through", () => {
    expect(resolveDatabaseUrl("file:/var/db/arena.db", "/repo")).toBe("file:/var/db/arena.db");
    expect(resolveDatabaseUrl("libsql://example.turso.io", "/repo")).toBe("libsql://example.turso.io");
  });
});

describe("parseVoicesMap", () => {
  test("parses valid per-language voice pairs", () => {
    expect(parseVoicesMap('{"hi-IN":{"primary":"a","secondary":"b"},"ta-IN":{}}')).toEqual({
      "hi-IN": { primary: "a", secondary: "b" },
      "ta-IN": {},
    });
    expect(parseVoicesMap(undefined)).toBeNull();
  });

  test("rejects malformed maps", () => {
    expect(() => parseVoicesMap("not json")).toThrow();
    expect(() => parseVoicesMap("[]")).toThrow();
    expect(() => parseVoicesMap('{"hi-IN":"speaker"}')).toThrow();
  });
});

describe("loadConfig", () => {
  test("reads models, models defaults and limits concurrency", () => {
    const cfg = loadConfig({
      SARVAM_API_KEY: "k",
      BULBUL_MODEL_PRO: "bulbul:v4-pro",
      BULBUL_MODEL_BASELINE: "bulbul:v4-flash",
      SAARAS_MODEL: "saaras:v4",
      SAARAS_MODE: "transcribe",
      SARVAM_105B_MODEL: "sarvam-105b-conversations",
      HARNESS_CONCURRENCY: "99",
      HARNESS_SAMPLE_RATE: "24000",
    });
    expect(cfg.models.pro.modelId).toBe("bulbul:v4-pro");
    expect(loadConfig({}).sttMode).toBe("auto");
    expect(loadConfig({ SAARAS_MODE: "bogus" }).sttMode).toBe("auto");
    expect(cfg.models.baseline.isBaseline).toBe(true);
    expect(cfg.sttModel).toBe("saaras:v4");
    expect(cfg.sttMode).toBe("transcribe");
    expect(cfg.concurrency).toBe(8);
    expect(cfg.speechSampleRate).toBe(24000);
    expect(cfg.baseUrl).toBe("https://api.sarvam.ai");
  });

  test("applies voice JSON override per model", () => {
    const cfg = loadConfig({
      BULBUL_PRO_VOICES_JSON: '{"hi-IN":{"primary":"pro_male","secondary":"pro_female"}}',
    });
    expect(cfg.models.pro.voices["hi-IN"]).toEqual({ primary: "pro_male", secondary: "pro_female" });
    // baseline keeps the built-in catalog voices
    expect(cfg.models.baseline.voices["hi-IN"]?.primary).toBe("aparna_hi_customer");
  });
});
