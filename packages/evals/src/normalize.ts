/**
 * Text normalization for comparing the prompt we synthesised against
 * the Saaras transcript that came back (the "round trip").
 *
 * Rules (documented in docs/EVALS.md §2.1):
 *  - NFC, lowercase, strip zero-width characters
 *  - all supported Indic digits -> ASCII digits
 *  - ₹ / Rs / rupees -> "rs", % -> "percent"
 *  - thousands commas removed inside numbers (2,54,900 -> 254900)
 *  - everything that is not a letter, mark or digit becomes a space
 *  - whitespace collapsed
 */

/** Code point of digit zero for each supported script: Devanagari, Bengali, Gurmukhi, Gujarati,
 *  Odia, Tamil, Telugu, Kannada, Malayalam. Digits are contiguous: base + n. */
const INDIC_DIGIT_BASES = [
  0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66,
] as const;

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF\u00AD]/g;

/** Convert Devanagari/Bengali/Tamil/... numerals to ASCII digits. */
export function toAsciiDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    let replaced = false;
    for (const base of INDIC_DIGIT_BASES) {
      if (cp >= base && cp <= base + 9) {
        out += String(cp - base);
        replaced = true;
        break;
      }
    }
    if (!replaced) out += ch;
  }
  return out;
}

/** Remove thousands separators (western and Indian grouping) inside numbers. */
function stripDigitGrouping(s: string): string {
  let prev = "";
  let cur = s;
  while (cur !== prev) {
    prev = cur;
    cur = cur.replace(/(\d),(\d)/g, "$1$2");
  }
  return cur;
}

export function normalizeText(input: string): string {
  let s = input.normalize("NFC").toLowerCase();
  s = toAsciiDigits(s);
  s = s.replace(ZERO_WIDTH, "");
  s = s.replace(/₹/g, " rs ");
  s = s.replace(/\b(?:rs|inr)\.?(?=\s|\d|$)/g, " rs ");
  s = s.replace(/\brupees?\b/g, " rs ");
  s = s.replace(/%/g, " percent ");
  s = stripDigitGrouping(s);
  // keep letters, combining marks and digits; everything else -> space
  s = s.replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

export function tokenize(normalized: string): string[] {
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}

const graphemeSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Split into user-perceived characters (grapheme clusters) for CER. */
export function graphemes(s: string): string[] {
  return [...graphemeSegmenter.segment(s)].map((x) => x.segment);
}

const CONTROL_TAG = /<([a-zA-Z_\- ]{1,24})>|\[([A-Z][A-Z_\- ]{1,24})\]/g;

/** Control markup such as <whisper> or [LAUGH] that should not be read aloud. */
export function extractControlTags(text: string): { raw: string; word: string }[] {
  const out: { raw: string; word: string }[] = [];
  for (const m of text.matchAll(CONTROL_TAG)) {
    const word = (m[1] ?? m[2] ?? "").trim();
    if (word) out.push({ raw: m[0], word });
  }
  return out;
}

export function stripControlTags(text: string): string {
  return text.replace(CONTROL_TAG, " ");
}

/** Strip `SPEAKER_1:` style labels used by conversation prompts. */
export function stripSpeakerLabels(text: string): string {
  return text.replace(/^\s*SPEAKER_\d+\s*:\s*/gim, "");
}

export interface DialogueTurn {
  speaker: "SPEAKER_1" | "SPEAKER_2" | string;
  text: string;
}

/** Parse a conversation prompt into turns. Non-dialogue prompts return one turn. */
export function parseDialogue(text: string): DialogueTurn[] {
  const turns: DialogueTurn[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(SPEAKER_[A-Z0-9]+)\s*:\s*(.*)$/i.exec(line);
    if (m?.[1]) {
      const text = (m[2] ?? "").trim();
      if (text) turns.push({ speaker: m[1].toUpperCase(), text });
    } else if (line.trim()) {
      if (turns.length > 0) {
        const last = turns[turns.length - 1]!;
        last.text = `${last.text} ${line.trim()}`;
      } else {
        turns.push({ speaker: "SPEAKER_1", text: line.trim() });
      }
    }
  }
  return turns;
}
