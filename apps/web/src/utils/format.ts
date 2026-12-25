/**

Formatting helpers shared by pages. Keep numbers consistent with docs/EVALS.md. */

export function fmtPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function fmtNum(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-IN");
}

export function modelShort(modelId: string): string {
  return modelId.replace(/^bulbul:/, "");
}

export function languageLabel(code: string): string {
  const map: Record<string, string> = {
    "hi-IN": "Hindi",
    "en-IN": "English (India)",
    "ta-IN": "Tamil",
  };
  return map[code] ?? code;
}
