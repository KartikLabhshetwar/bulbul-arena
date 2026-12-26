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
  // ordinals
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
  thirtieth: 30,
  fortieth: 40,
  fiftieth: 50,
  sixtieth: 60,
  seventieth: 70,
  eightieth: 80,
  ninetieth: 90,
  // Hindi (Devanagari; ASR spells numbers in words for some languages)
  शून्य: 0,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  छः: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  ग्यारह: 11,
  बारह: 12,
  तेरह: 13,
  चौदह: 14,
  पंद्रह: 15,
  पन्द्रह: 15,
  सोलह: 16,
  सत्रह: 17,
  अठारह: 18,
  उन्नीस: 19,
  बीस: 20,
  इक्कीस: 21,
  बाईस: 22,
  तेईस: 23,
  चौबीस: 24,
  पच्चीस: 25,
  छब्बीस: 26,
  सत्ताईस: 27,
  अट्ठाईस: 28,
  उनतीस: 29,
  तीस: 30,
  इकतीस: 31,
  बत्तीस: 32,
  तैंतीस: 33,
  चौंतीस: 34,
  पैंतीस: 35,
  छत्तीस: 36,
  सैंतीस: 37,
  अड़तीस: 38,
  उनतालीस: 39,
  चालीस: 40,
  इकतालीस: 41,
  बयालीस: 42,
  तैंतालीस: 43,
  चवालीस: 44,
  पैंतालीस: 45,
  छियालीस: 46,
  सैंतालीस: 47,
  अड़तालीस: 48,
  उनचास: 49,
  पचास: 50,
  इक्यावन: 51,
  बावन: 52,
  तिरेपन: 53,
  चौवन: 54,
  पचपन: 55,
  छप्पन: 56,
  सत्तावन: 57,
  अट्ठावन: 58,
  उनसठ: 59,
  साठ: 60,
  इकसठ: 61,
  बासठ: 62,
  तिरेसठ: 63,
  चौंसठ: 64,
  पैंसठ: 65,
  छियासठ: 66,
  सड़सठ: 67,
  अड़सठ: 68,
  उनहत्तर: 69,
  सत्तर: 70,
  इकहत्तर: 71,
  बहत्तर: 72,
  तिहत्तर: 73,
  चौहत्तर: 74,
  पचहत्तर: 75,
  छिहत्तर: 76,
  सतहत्तर: 77,
  अठहत्तर: 78,
  उन्यासी: 79,
  अस्सी: 80,
  इक्यासी: 81,
  बयासी: 82,
  तिरासी: 83,
  चौरासी: 84,
  पचासी: 85,
  छियासी: 86,
  सत्तासी: 87,
  अट्ठासी: 88,
  नवासी: 89,
  नब्बे: 90,
  इक्यानवे: 91,
  बानवे: 92,
  तिरानवे: 93,
  चौरानवे: 94,
  पंचानवे: 95,
  छियानवे: 96,
  सत्तानवे: 97,
  अट्ठानवे: 98,
  निन्यानवे: 99,
  सौ: 100,
  हज़ार: 1000,
  हजार: 1000,
  लाख: 100000,
  करोड़: 10000000,
  // Tamil small numbers
  ஒன்று: 1,
  இரண்டு: 2,
  மூன்று: 3,
  நான்கு: 4,
  ஐந்து: 5,
  ஆறு: 6,
  ஏழு: 7,
  எட்டு: 8,
  ஒன்பது: 9,
  பத்து: 10,
  நூறு: 100,
  ஆயிரம்: 1000,
};

/** Parse a contiguous run of English number words into digit tokens. */
function parseNumberRun(run: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  let current = 0;
  let started = false;
  let last: "unit" | "tens" | "scale" = "unit";
  // "twenty twenty seven" -> prefix "20" + 27 -> 2027; "nineteen eighty four" -> 1984
  let prefix = "";

  const flush = () => {
    if (!started) return;
    out.push(prefix + String(total + current));
    total = 0;
    current = 0;
    prefix = "";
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
        if (prefix === "" && total === 0 && current >= 10 && current <= 99) {
          // Year pair: "twenty twenty seven" -> 2027, "nineteen eighty four" -> 1984
          prefix = String(current);
          current = 0;
        } else {
          flush();
        }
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
const MONTH_CANONICAL: Record<string, string> = {
  january: "january", february: "february", march: "march", april: "april", may: "may",
  june: "june", july: "july", august: "august", september: "september", october: "october",
  november: "november", december: "december",
  जनवरी: "january", फरवरी: "february", फ़रवरी: "february", मार्च: "march", अप्रैल: "april", मई: "may",
  जून: "june", जुलाई: "july", अगस्त: "august", सितंबर: "september", सितम्बर: "september",
  अक्टूबर: "october", अक्तूबर: "october", नवंबर: "november", दिसंबर: "december", दिसम्बर: "december",
  ஜனவரி: "january", பிப்ரவரி: "february", மார்ச்: "march", ஏப்ரல்: "april", மே: "may", ஜூன்: "june",
  ஜூலை: "july", ஆகஸ்ட்: "august", செப்டம்பர்: "september", அக்டோபர்: "october", நவம்பர்: "november",
  டிசம்பர்: "december", திசம்பர்: "december",
};

/**
 * Put day+month in the same order everywhere: "15 December 2026" and "December 15, 2026"
 * both become "december 15 2026".
 */
function canonicalizeDates(s: string): string {
  const raw = s.split(" ").filter(Boolean);
  const toks = raw.map((t) => MONTH_CANONICAL[t] ?? t);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const a = toks[i]!;
    const b = toks[i + 1];
    if (/^\d{1,2}$/.test(a) && b !== undefined && MONTH_CANONICAL[b] !== undefined) {
      out.push(b, a);
      i += 2;
      continue;
    }
    if (MONTH_CANONICAL[a] !== undefined && b !== undefined && /^\d{1,2}$/.test(b)) {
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

/**
 * Canonicalise digit sequences so spoken and printed forms meet:
 *  - ≥4 single-digit tokens collapse ("4 8 2 7 1 5" -> "482715")
 *  - phone-like digit runs with ≥7 digits collapse ("1800 123 4567" and
 *    "1 8 0 0 1 2 3 4 5 6 7" both -> "18001234567")
 *  - "9 25" (decimal/percentage) and "5 30" (clock) stay separate.
 */
function collapseDigitRuns(s: string): string {
  const toks = s.split(" ").filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    if (/^\d+$/.test(toks[i]!)) {
      let j = i;
      let digitCount = 0;
      while (j < toks.length && /^\d+$/.test(toks[j]!)) {
        digitCount += toks[j]!.length;
        j++;
      }
      const run = toks.slice(i, j);
      const allSingle = run.every((t) => t.length === 1);
      if ((allSingle && run.length >= 4) || digitCount >= 7) out.push(run.join(""));
      else out.push(...run);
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
  // Tamil transliteration variants for the same consonant cluster (லக்ஷ்மி ~ லட்சுமி).
  s = s.replace(/க்ஷ/g, "ட்ச");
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
  // Ordinal suffixes ("5th", "5-ஆம்", "5वें") read the same as the cardinal number.
  s = s.replace(/\b(\d+)(?:st|nd|rd|th)\b/g, "$1");
  s = s.replace(/(\d+)\s*(?:ஆம்|ாம்|வது)/g, "$1");
  s = s.replace(/(\d+)\s*(?:वें|वीं|वाँ|वां)/g, "$1");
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
