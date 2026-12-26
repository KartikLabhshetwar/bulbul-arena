import { describe, expect, test } from "bun:test";

import {
  convertNumberWords,
  extractControlTags,
  graphemes,
  normalizeText,
  parseDialogue,
  stripControlTags,
  stripSpeakerLabels,
  toAsciiDigits,
  tokenize,
} from "./normalize";

describe("toAsciiDigits", () => {
  test("converts devanagari, tamil, bengali and telugu digits", () => {
    expect(toAsciiDigits("१२३")).toBe("123");
    expect(toAsciiDigits("௨௫")).toBe("25");
    expect(toAsciiDigits("০৭৯")).toBe("079");
    expect(toAsciiDigits("౦౧౯")).toBe("019");
  });
});

describe("normalizeText", () => {
  test("handles currency, grouping, punctuation and date order in Hindi", () => {
    expect(normalizeText("आपका ₹2,549 का बिल 15 दिसंबर 2026 तक जमा करें।")).toBe(
      "आपका rs 2549 का बिल december 15 2026 तक जमा करें",
    );
  });

  test("indian digit grouping (lakh) collapses fully", () => {
    expect(normalizeText("₹2,54,900")).toBe("rs 254900");
  });

  test("Rs. / rupees / INR map to rs, % to percent", () => {
    expect(normalizeText("Rs. 500")).toBe("rs 500");
    expect(normalizeText("500 rupees")).toBe("500 rs");
    expect(normalizeText("INR 1200")).toBe("rs 1200");
    expect(normalizeText("50%")).toBe("50 percent");
    expect(normalizeText("₹ 1,250")).toBe("rs 1250");
  });

  test("strips zero-width characters and punctuation", () => {
    expect(normalizeText("Hello\u200b,  world! (test)")).toBe("hello world test");
  });

  test("p.m. / a.m. collapse to pm / am", () => {
    expect(normalizeText("before 5:30 p.m.")).toBe("before 5 30 pm");
    expect(normalizeText("at 9 a.m.")).toBe("at 9 am");
    expect(normalizeText("at 9 AM")).toBe("at 9 am");
  });

  test("English number words become digits", () => {
    expect(convertNumberWords("four eight two seven one five")).toBe("4 8 2 7 1 5");
    expect(convertNumberWords("one hundred and twenty seconds")).toBe("120 seconds");
    expect(convertNumberWords("before five thirty pm")).toBe("before 5 30 pm");
    expect(convertNumberWords("twenty five")).toBe("25");
    expect(convertNumberWords("two lakh fifty thousand")).toBe("250000");
    expect(convertNumberWords("two thousand five hundred")).toBe("2500");
    expect(convertNumberWords("please do not share it")).toBe("please do not share it");
    expect(normalizeText("twenty-eighth february twenty twenty-seven")).toBe("february 28 2027");
    expect(normalizeText("nineteen eighty four")).toBe("1984");
    expect(normalizeText("अठारह हज़ार सात सौ पचास रुपये")).toBe("18750 rs");
    expect(normalizeText("तीन जनवरी दो हज़ार सत्ताईस")).toBe("january 3 2027");
    expect(normalizeText("எட்டு நிமிடங்களுக்கு")).toBe("8 நிமிடங்களுக்கு");
  });

  test("phone groups, spaced digits and ordinals canonicalise", () => {
    expect(normalizeText("Call 1800 123 4567 for help.")).toBe("call 18001234567 for help");
    expect(normalizeText("Call one eight zero zero one two three four five six seven.")).toBe(
      "call 18001234567",
    );
    expect(normalizeText("deducted on the 5th of every month")).toBe(
      "deducted on the 5 of every month",
    );
    expect(normalizeText("EMI 5-ஆம் தேதி")).toBe("emi 5 தேதி");
    expect(normalizeText("5ஆம் தேதி")).toBe("5 தேதி");
    expect(normalizeText("லக்ஷ்மி")).toBe("லட்ச்மி");
  });

  test("tokenize splits a normalised string", () => {
    expect(tokenize("a b  c")).toEqual(["a", "b", "c"]);
    expect(tokenize("")).toEqual([]);
  });

  test("graphemes keeps combining marks with their base", () => {
    // हिं (base + vowel sign + anusvara) and दी (base + vowel sign) are two grapheme clusters
    expect(graphemes("हिंदी")).toEqual(["हिं", "दी"]);
    expect(graphemes("abc").length).toBe(3);
  });
});

describe("control tags", () => {
  test("extracts and strips <whisper> / [LAUGH]", () => {
    const text = "Say it <whisper> now [LAUGH]";
    expect(extractControlTags(text).map((t) => t.word)).toEqual(["whisper", "LAUGH"]);
    expect(stripControlTags(text)).not.toContain("whisper");
    expect(stripControlTags(text)).not.toContain("LAUGH");
  });
});

describe("speaker labels", () => {
  test("strips SPEAKER_n labels and parses turns", () => {
    const dlg = "SPEAKER_1: नमस्ते\nSPEAKER_2: कितना है?";
    expect(stripSpeakerLabels(dlg)).toBe("नमस्ते\nकितना है?");
    expect(parseDialogue(dlg)).toEqual([
      { speaker: "SPEAKER_1", text: "नमस्ते" },
      { speaker: "SPEAKER_2", text: "कितना है?" },
    ]);
  });

  test("plain text parses as a single turn", () => {
    expect(parseDialogue("Just one line")).toEqual([{ speaker: "SPEAKER_1", text: "Just one line" }]);
  });
});
