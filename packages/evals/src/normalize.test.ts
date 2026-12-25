import { describe, expect, test } from "bun:test";

import {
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
  test("handles currency, grouping and punctuation in Hindi", () => {
    expect(normalizeText("आपका ₹2,549 का बिल 15 दिसंबर 2026 तक जमा करें।")).toBe(
      "आपका rs 2549 का बिल 15 दिसंबर 2026 तक जमा करें",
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
