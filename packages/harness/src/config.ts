import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dir, "../../..");
export const CORPUS_PATH = path.join(REPO_ROOT, "corpus", "prompts.json");
export const CLIPS_DIR = path.join(REPO_ROOT, "data", "clips");
export const REPORTS_DIR = path.join(REPO_ROOT, "data", "reports");

export type ModelKey = "pro" | "baseline";

export interface VoicePair {
  primary?: string;
  secondary?: string;
}

export type VoiceMap = Record<string, VoicePair>;

export interface ModelConfig {
  key: ModelKey;
  modelId: string;
  displayName: string;
  isBaseline: boolean;
  voices: VoiceMap;
}

export interface HarnessConfig {
  apiKey: string;
  baseUrl: string;
  models: Record<ModelKey, ModelConfig>;
  sttModel: string;
  sttMode: SttMode;
  chatModel: string;
  databaseUrl: string;
  speechSampleRate: number;
  concurrency: number;
  requestTimeoutMs: number;
}

/**
 * Defaults are personas from the public `bulbul:v4-flash` catalog (docs: voices guide).
 * Override per model with BULBUL_PRO_VOICES_JSON / BULBUL_BASELINE_VOICES_JSON once
 * the Bulbul v4 Pro voice list is known from the hackathon Discord.
 * A language with no entry omits `speaker` and uses the model's default persona.
 */
const DEFAULT_VOICES: VoiceMap = {
  "hi-IN": { primary: "aparna_hi_customer", secondary: "shubh_hi_ecomm" },
  "en-IN": { primary: "shubh_enhi_banking", secondary: "sanchita_en_companion" },
  "ta-IN": {},
};

export function parseVoicesMap(raw: string | undefined): VoiceMap | null {
  if (!raw?.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('BULBUL_*_VOICES_JSON must be JSON like {"hi-IN":{"primary":"name","secondary":"name"}}');
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Voices env must be a JSON object keyed by language code");
  }
  const out: VoiceMap = {};
  for (const [language, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error(`Voices entry for ${language} must be an object {primary?, secondary?}`);
    }
    const rec = value as Record<string, unknown>;
    const pair: VoicePair = {};
    if (typeof rec.primary === "string" && rec.primary) pair.primary = rec.primary;
    if (typeof rec.secondary === "string" && rec.secondary) pair.secondary = rec.secondary;
    out[language] = pair;
  }
  return out;
}

/**
 * better-t-stack stores SQLite at the repo root (local.db) while apps/server/.env
 * references it relative to apps/server (`file:../../local.db`). Resolve any relative
 * `file:` URL against the repo root so the harness works from any cwd.
 */
const STT_MODES = ["auto", "transcribe", "translate", "verbatim", "translit", "codemix"] as const;
export type SttMode = (typeof STT_MODES)[number];

function parseSttMode(raw: string | undefined): SttMode {
  const value = raw?.trim();
  return STT_MODES.find((m) => m === value) ?? "auto";
}

export function resolveDatabaseUrl(raw: string | undefined, repoRoot: string): string {
  const value = raw?.trim() || "file:../../local.db";
  if (!value.startsWith("file:")) return value;
  const filePath = value.slice("file:".length);
  if (path.isAbsolute(filePath)) return `file:${filePath}`;
  return `file:${path.join(repoRoot, path.basename(filePath))}`;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  repoRoot = REPO_ROOT,
): HarnessConfig {
  const proModelId = env.BULBUL_MODEL_PRO?.trim() || "bulbul:v4-pro";
  const baselineModelId = env.BULBUL_MODEL_BASELINE?.trim() || "bulbul:v4-flash";
  const num = (raw: string | undefined, fallback: number) => {
    const n = Number.parseInt(raw ?? "", 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    apiKey: env.SARVAM_API_KEY?.trim() || "",
    baseUrl: (env.SARVAM_BASE_URL?.trim() || "https://api.sarvam.ai").replace(/\/+$/, ""),
    models: {
      pro: {
        key: "pro",
        modelId: proModelId,
        displayName: proModelId,
        isBaseline: false,
        voices: parseVoicesMap(env.BULBUL_PRO_VOICES_JSON) ?? DEFAULT_VOICES,
      },
      baseline: {
        key: "baseline",
        modelId: baselineModelId,
        displayName: baselineModelId,
        isBaseline: true,
        voices: parseVoicesMap(env.BULBUL_BASELINE_VOICES_JSON) ?? DEFAULT_VOICES,
      },
    },
    sttModel: env.SAARAS_MODEL?.trim() || "saaras:v4",
    // `auto` picks codemix for code-mixed prompts and transcribe for single-script prompts
    // (see resolveSttMode in run.ts). Set SAARAS_MODE to force one mode for all prompts.
    sttMode: parseSttMode(env.SAARAS_MODE),
    // `sarvam-105b` reasons by default and can burn the whole token budget; the conversations
    // variant is the same 105B model with reasoning always off, which is right for JSON bug cards.
    chatModel: env.SARVAM_105B_MODEL?.trim() || "sarvam-105b-conversations",
    databaseUrl: resolveDatabaseUrl(env.DATABASE_URL, repoRoot),
    speechSampleRate: num(env.HARNESS_SAMPLE_RATE, 22050),
    concurrency: Math.min(8, Math.max(1, num(env.HARNESS_CONCURRENCY, 3))),
    requestTimeoutMs: num(env.HARNESS_TIMEOUT_MS, 120000),
  };
}
