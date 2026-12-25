import { extractCriticalTokens, matchCriticalTokens, type CriticalToken } from "./critical";
import { characterErrorRate, wordErrorRate } from "./distance";
import {
  canonicalTokens,
  extractControlTags,
  graphemes,
  normalizeText,
  stripControlTags,
  stripSpeakerLabels,
  tokenize,
} from "./normalize";

export interface TranscriptEvalInput {
  /** Raw prompt text as sent to TTS (may contain <tags> or SPEAKER_n: labels). */
  promptText: string;
  /** BCP-47 language code of the prompt, e.g. hi-IN. */
  language?: string;
  /** Explicit critical terms from the corpus (names, places). */
  critical?: string[];
  /** Raw Saaras transcript. */
  transcript: string;
}

export interface TranscriptEval {
  normalizedReference: string;
  normalizedHypothesis: string;
  wer: number;
  cer: number;
  edits: {
    substitutions: number;
    deletions: number;
    insertions: number;
    hits: number;
    refTokens: number;
    hypTokens: number;
  };
  criticalTokens: CriticalToken[];
  criticalTokenAcc: number | null;
  numbersOk: boolean | null;
  namesOk: boolean | null;
  tagLeak: boolean | null;
  controlTags: string[];
  ops: ("equal" | "sub" | "del" | "ins")[];
}

/** Reference text actually meant to be spoken: no control tags, no speaker labels. */
export function referenceText(promptText: string): string {
  return stripSpeakerLabels(stripControlTags(promptText)).replace(/\s+/g, " ").trim();
}

/**
 * Score one round trip: prompt -> Bulbul -> audio -> Saaras -> transcript.
 * This is a pipeline measurement (TTS + STT); see docs/EVALS.md §2 for limits.
 */
export function evaluateTranscript(input: TranscriptEvalInput): TranscriptEval {
  const refRaw = referenceText(input.promptText);
  const refNorm = normalizeText(refRaw);
  const hypNorm = normalizeText(input.transcript);
  const refTokens = canonicalTokens(refRaw);
  const hypTokens = canonicalTokens(input.transcript);

  const wordRes = wordErrorRate(refTokens, hypTokens);
  const charRes = characterErrorRate(graphemes(refTokens.join(" ")), graphemes(hypTokens.join(" ")));

  const specs = extractCriticalTokens({
    text: input.promptText,
    language: input.language,
    critical: input.critical,
  });
  const crit = matchCriticalTokens(specs, hypNorm);

  const tags = extractControlTags(input.promptText);
  let tagLeak: boolean | null = null;
  if (tags.length > 0) {
    const hypSet = new Set(tokenize(hypNorm));
    tagLeak = tags.some((t) => hypSet.has(normalizeText(t.word)));
  }

  return {
    normalizedReference: refNorm,
    normalizedHypothesis: hypNorm,
    wer: wordRes.wer,
    cer: charRes.cer,
    edits: {
      substitutions: wordRes.alignment.substitutions,
      deletions: wordRes.alignment.deletions,
      insertions: wordRes.alignment.insertions,
      hits: wordRes.alignment.hits,
      refTokens: refTokens.length,
      hypTokens: hypTokens.length,
    },
    criticalTokens: crit.tokens,
    criticalTokenAcc: crit.accuracy,
    numbersOk: crit.numbersOk,
    namesOk: crit.namesOk,
    tagLeak,
    controlTags: tags.map((t) => t.word),
    ops: wordRes.alignment.ops,
  };
}
