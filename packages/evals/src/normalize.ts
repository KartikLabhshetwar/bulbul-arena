/**
 * Text normalization for comparing the prompt we synthesised against
 * the Saaras transcript that came back (the "round trip").
 *
 * Rules (documented in docs/EVALS.md §2.1):
 *  - NFC, lowercase, strip zero-width characters
 *  - all supported Indic digits -> ASCII digits
 *  - ₹ / Rs / rupees -> "rs", % -> "percent", p.m./a.m. -> pm/am
 *  - thousands commas removed inside numbers (2,54,900 -> 254900)
 *  - English number words -> digits ("one hundred and twenty" -> 120,
 *    "four eight two" -> "4 8 2", "five thirty pm" -> "5 30 pm")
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

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  lakhs: 100000,
  lac: 100000,
  crore: 10000000,
  crores: 10000000,
};

/** Parse a contiguous run of English number words into digit tokens. */
function parseNumberRun(run: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  let current = 0;
  let started = false;
  let last: "unit" | "tens" | "scale" = "unit";

  const flush = () => {
    if (!started) return;
    out.push(String(total + current));
    total = 0;
    current = 0;
    started = false;
    last = "unit";
  };

  for (const tok of run) {
    if (tok === "and") continue;
    // "two point five" normalizes identically to "2.5" -> "2 5"
    if (tok === "point") {
      flush();
      continue;
    }
    const val = NUMBER_WORDS[tok];
    if (val === undefined) continue;

    if (val === 100) {
      current = (started ? current : 1) * 100;
      started = true;
      last = "scale";
    } else if (val >= 1000) {
      const chunk = started ? current : 1;
      total += chunk * val;
      current = 0;
      // keep started so a trailing scale flushes as a number ("two lakh" -> 200000)
      started = true;
      last = "scale";
    } else if (val <= 9) {
      if (started && last === "unit") flush();
      else if (started && last === "tens") {
        current += val;
        last = "unit";
        continue;
      } else if (started && current >= 100) {
        current += val;
        last = "unit";
        continue;
      }
      current = val;
      started = true;
      last = "unit";
    } else if (val <= 19) {
      if (started && current >= 100) {
        current += val;
        last = "tens";
        continue;
      }
      flush();
      current = val;
      started = true;
      last = "tens";
    } else {
      // tens 20..90
      if (started && last === "unit" && current < 10 && total === 0) {
        // "five thirty" is two numbers (clock time), not 35
        flush();
      } else if (started && last === "unit") {
        flush();
      } else if (started && last === "tens") {
        flush();
      }
      current += val;
      started = true;
      last = "tens";
    }
  }
  flush();
  return out;
}

/** Convert English number words to digits; leaves other tokens untouched. */
export function convertNumberWords(text: string): string {
  const toks = text.split(" ").filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const tok = toks[i]!;
    if (NUMBER_WORDS[tok] === undefined) {
      out.push(tok);
      i++;
      continue;
    }
    const run: string[] = [];
    while (i < toks.length) {
      const t = toks[i]!;
      if (NUMBER_WORDS[t] !== undefined || t === "point") {
        run.push(t);
        i++;
        continue;
      }
      if (t === "and" && i + 1 < toks.length && NUMBER_WORDS[toks[i + 1]!] !== undefined) {
        run.push(t);
        i++;
        continue;
      }
      break;
    }
    out.push(...parseNumberRun(run));
  }
  return out.join(" ");
}

/** Month names for the corpus languages (English, Hindi, Tamil) for date-order canonicalisation. */
const MONTH_WORDS = new Set([
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "जनवरी", "फरवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "सितम्बर", "अक्टूबर", "अक्तूबर", "नवंबर", "दिसंबर", "दिसम्बर",
  "ஜனவரி", "பிப்ரவரி", "மார்ச்", "ஏப்ரல்", "மே", "ஜூன்", "ஜூலை", "ஆகஸ்ட்", "செப்டம்பர்", "அக்டோபர்", "நவம்பர்", "டிசம்பர்", "திசம்பர்",
]);

/**
 * Put day+month in the same order everywhere: "15 December 2026" and "December 15, 2026"
 * both become "december 15 2026".
 */
function canonicalizeDates(s: string): string {
  const toks = s.split(" ").filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const a = toks[i]!;
    const b = toks[i + 1];
    if (/^\d{1,2}$/.test(a) && b !== undefined && MONTH_WORDS.has(b)) {
      out.push(b, a);
      i += 2;
      continue;
    }
    if (MONTH_WORDS.has(a) && b !== undefined && /^\d{1,2}$/.test(b)) {
      out.push(a, b);
      i += 2;
      continue;
    }
    out.push(a);
    i++;
  }
  return out.join(" ");
}

/** Spoken-word forms of "rupee(s)" in the supported languages -> rs. */
const CURRENCY_WORDS =
  /(?:रुपये|रुपए|रुपया|रुपयों|ரூபீஸ்|ருபீஸ்|ரூபாய்|ருபாய்|రూపాయలు|రూపాయి|ರೂಪಾಯಿ|രൂപ|টাকা|রুপি|રૂપિયા|ਰੁਪਏ|rupaye|rupaya|rupay)/g;

/** Collapse a run of ≥4 single-digit tokens into one number ("4 8 2 7 1 5" -> "482715"). */
function collapseDigitRuns(s: string): string {
  const toks = s.split(" ").filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    if (/^\d$/.test(toks[i]!)) {
      let j = i;
      while (j < toks.length && /^\d$/.test(toks[j]!)) j++;
      if (j - i >= 4) out.push(toks.slice(i, j).join(""));
      else out.push(...toks.slice(i, j));
      i = j;
      continue;
    }
    out.push(toks[i]!);
    i++;
  }
  return out.join(" ");
}

export function normalizeText(input: string): string {
  let s = input.normalize("NFC").toLowerCase();
  s = toAsciiDigits(s);
  s = s.replace(ZERO_WIDTH, "");
  s = s.replace(/₹/g, " rs ");
  s = s.replace(/\b(?:rs|inr)\.?(?=\s|\d|$)/g, " rs ");
  s = s.replace(/\brupees?\b/g, " rs ");
  s = s.replace(CURRENCY_WORDS, " rs ");
  s = s.replace(/%/g, " percent ");
  s = s.replace(/\bp\.?\s?m\.?(?![a-z])/g, " pm ");
  s = s.replace(/\ba\.?\s?m\.?(?![a-z])/g, " am ");
  // Spoken form of abbreviations: "Dr." / "डॉ." / "डॉक्टर" -> doctor
  s = s.replace(/डॉक्टर|डॉ/g, " doctor ");
  s = s.replace(/\bdr\b/g, " doctor ");
  s = stripDigitGrouping(s);
  // keep letters, combining marks and digits; everything else -> space
  s = s.replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = convertNumberWords(s);
  s = collapseDigitRuns(s);
  s = canonicalizeDates(s);
  return s;
}

/**
 * Token stream used for WER / CER: normalised tokens minus spoken currency/percent markers
 * ("rs", "percent"). Whether ASR writes "₹850", "850 रुपये" or "850 rupees", and whether the
 * marker lands before or after the number, is a transcription convention — the digits themselves
 * are still scored via critical tokens.
 */
export function canonicalTokens(text: string): string[] {
  return tokenize(normalizeText(text)).filter((t) => t !== "rs" && t !== "percent");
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
