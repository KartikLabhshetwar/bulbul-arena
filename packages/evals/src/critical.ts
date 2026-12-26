import { characterErrorRate } from "./distance";
import {
  graphemes,
  normalizeText,
  stripControlTags,
  stripSpeakerLabels,
  tokenize,
} from "./normalize";

export type CriticalKind = "amount" | "number" | "percent" | "otp" | "name" | "latin";

export interface CriticalToken {
  raw: string;
  normalized: string;
  kind: CriticalKind;
  found: boolean;
}

export interface CriticalTokenSpec {
  raw: string;
  normalized: string;
  kind: CriticalKind;
}

export interface CriticalExtractionInput {
  text: string;
  language?: string;
  /** Explicit terms from the corpus (names, unusual words). */
  critical?: string[];
  /** Auto-extract Latin tokens as critical when the sent language is not English-India. */
  extractLatin?: boolean;
}

/**
 * Pull the tokens whose failure changes meaning — amounts, numbers, OTPs,
 * dates/times (digits) and explicitly annotated names — out of a prompt.
 */
export function extractCriticalTokens(input: CriticalExtractionInput): CriticalTokenSpec[] {
  const text = stripSpeakerLabels(stripControlTags(input.text));
  const out: CriticalTokenSpec[] = [];
  const seen = new Set<string>();

  const push = (raw: string, kind: CriticalKind) => {
    const normalized = normalizeText(raw);
    if (!normalized) return;
    const key = `${kind}:${normalized}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ raw: raw.trim(), normalized, kind });
  };

  // OTP-like groups of single digits: "4 8 2 7 1 5"
  const otpMatches = [...text.matchAll(/\b(?:\d\s+){3,}\d\b/g)];
  for (const m of otpMatches) push(m[0], "otp");

  // Currency amounts: ₹2,549 / Rs. 500 / INR 1200
  const amountMatches = [...text.matchAll(/(?:₹|rs\.?|inr)\s?([0-9][0-9,]*(?:\.[0-9]+)?)/gi)];
  for (const m of amountMatches) push(m[1]!, "amount");

  // Percentages
  const percentMatches = [...text.matchAll(/([0-9][0-9,]*(?:\.[0-9]+)?)\s?%/g)];
  for (const m of percentMatches) push(m[1]!, "percent");

  // Ranges already counted as OTP / amount / percent are skipped so the same digits
  // are not weighted twice in criticalTokenAcc.
  const covered = [...otpMatches, ...amountMatches, ...percentMatches].map((m) => [
    m.index,
    m.index + m[0].length,
  ] as const);
  const isCovered = (index: number) => covered.some(([start, end]) => index >= start && index < end);

  // Remaining numbers, dates and clock times (digit runs with , . :)
  for (const m of text.matchAll(/\d+(?:[.,:]\d+)*/g)) {
    if (!isCovered(m.index)) push(m[0], "number");
  }

  // Explicit corpus annotations (names, places, unusual words)
  for (const term of input.critical ?? []) push(term, "name");

  // Latin words inside Indian-language sentences (code-mix fidelity)
  const extractLatin = input.extractLatin ?? (input.language !== undefined && !/^en\b/i.test(input.language));
  if (extractLatin) {
    for (const m of text.matchAll(/[A-Za-z]{2,}/g)) push(m[0], "latin");
  }

  return out;
}

export interface CriticalMatchResult {
  tokens: CriticalToken[];
  accuracy: number | null;
  numbersOk: boolean | null;
  namesOk: boolean | null;
}

/** Match extracted critical tokens against the normalized transcript. */
export function matchCriticalTokens(
  specs: CriticalTokenSpec[],
  normalizedTranscript: string,
): CriticalMatchResult {
  const hypTokenList = tokenize(normalizedTranscript);
  const hypTokens = new Set(hypTokenList);
  const hypDigitsOnly = normalizedTranscript.replace(/\D/g, "");

  const tokens: CriticalToken[] = specs.map((spec) => {
    let found = false;
    switch (spec.kind) {
      case "amount":
      case "percent":
      case "latin":
        found = hypTokens.has(spec.normalized) || containsTokenSequence(normalizedTranscript, spec.normalized);
        break;
      case "number":
        // Phone/helpline groups ("1800 123 4567") are canonicalised in transcripts to one
        // digit run ("18001234567"), so parts of a >=3-digit number may match inside a token.
        found =
          hypTokens.has(spec.normalized) ||
          containsTokenSequence(normalizedTranscript, spec.normalized) ||
          (spec.normalized.length >= 3 && hypTokenList.some((t) => t.includes(spec.normalized)));
        break;
      case "otp": {
        const digits = spec.normalized.replace(/\D/g, "");
        found = (digits.length > 0 && hypDigitsOnly.includes(digits)) || hypTokens.has(spec.normalized);
        break;
      }
      case "name":
        // Indic names can be glued to postpositions or transliterated differently
        // (லட்சுமி vs லக்ஷ்மி) -> substring or small-CER window match.
        found =
          spec.normalized.length >= 4
            ? normalizedTranscript.includes(spec.normalized) ||
              fuzzyNamePresent(spec.normalized, hypTokenList)
            : hypTokens.has(spec.normalized);
        break;
    }
    return { ...spec, found };
  });

  const numeric = tokens.filter((t) => t.kind !== "name" && t.kind !== "latin");
  const numericFound = numeric.filter((t) => t.found).length;
  const names = tokens.filter((t) => t.kind === "name");
  const namesFound = names.filter((t) => t.found).length;

  return {
    tokens,
    accuracy: tokens.length === 0 ? null : tokens.filter((t) => t.found).length / tokens.length,
    numbersOk: numeric.length === 0 ? null : numericFound === numeric.length,
    namesOk: names.length === 0 ? null : namesFound === names.length,
  };
}

/**
 * Transliteration-tolerant match for annotated names: any window of the same token count
 * with character error rate <= 0.30 counts as the same name.
 */
function fuzzyNamePresent(name: string, hypTokens: string[]): boolean {
  const nameTokens = tokenize(name);
  const n = nameTokens.length;
  if (n === 0 || n > hypTokens.length) return false;
  const nameGraphemes = graphemes(name);
  for (let i = 0; i + n <= hypTokens.length; i++) {
    const windowText = hypTokens.slice(i, i + n).join(" ");
    if (windowText === name) return true;
    const { cer } = characterErrorRate(nameGraphemes, graphemes(windowText));
    if (cer <= 0.3) return true;
  }
  return false;
}

/** True when `needle` appears as a whole-token subsequence of `haystack`. */
function containsTokenSequence(haystack: string, needle: string): boolean {
  const h = tokenize(haystack);
  const n = tokenize(needle);
  if (n.length === 0 || n.length > h.length) return false;
  for (let i = 0; i + n.length <= h.length; i++) {
    let ok = true;
    for (let j = 0; j < n.length; j++) {
      if (h[i + j] !== n[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}
