import { describe, expect, test } from "bun:test";

import { evaluateTranscript, referenceText } from "./transcript";

const hindiBill = "आपका ₹2,549 का बिल 15 दिसंबर 2026 तक जमा करें।";

describe("referenceText", () => {
  test("strips speaker labels and control tags", () => {
    expect(referenceText("SPEAKER_1: Hello <whisper> there\nSPEAKER_2: Bye [LAUGH]")).toBe(
      "Hello there Bye",
    );
  });
});

describe("evaluateTranscript", () => {
  test("perfect round trip scores zero errors", () => {
    const r = evaluateTranscript({ promptText: hindiBill, language: "hi-IN", transcript: hindiBill });
    expect(r.wer).toBe(0);
    expect(r.cer).toBe(0);
    expect(r.criticalTokenAcc).toBe(1);
    expect(r.numbersOk).toBe(true);
    expect(r.tagLeak).toBeNull();
    expect(r.edits.hits).toBeGreaterThan(3);
  });

  test("missing amount raises WER and fails numbersOk", () => {
    const r = evaluateTranscript({
      promptText: hindiBill,
      language: "hi-IN",
      transcript: "आपका का बिल 15 दिसंबर 2026 तक जमा करें।",
    });
    expect(r.wer).toBeGreaterThan(0);
    expect(r.numbersOk).toBe(false);
    expect(r.criticalTokenAcc).toBeLessThan(1);
    expect(r.ops).toContain("del");
  });

  test("tag leak is detected when the tag word is spoken", () => {
    const r = evaluateTranscript({
      promptText: "I said <whisper> calm down now",
      language: "en-IN",
      transcript: "i said whisper calm down now",
    });
    expect(r.tagLeak).toBe(true);
    expect(r.controlTags).toEqual(["whisper"]);
  });

  test("no tag leak when tags are not spoken", () => {
    const r = evaluateTranscript({
      promptText: "I said <whisper> calm down now",
      language: "en-IN",
      transcript: "i said calm down now",
    });
    expect(r.tagLeak).toBe(false);
    expect(r.wer).toBe(0);
  });

  test("phone-number groups match spoken digit words", () => {
    const res = evaluateTranscript({
      promptText: "Call 1800 123 4567 for help.",
      transcript: "Call one eight zero zero one two three four five six seven for help.",
    });
    expect(res.wer).toBe(0);
    expect(res.numbersOk).toBe(true);
    expect(res.criticalTokenAcc).toBe(1);
  });

  test("word-spelled OTP and time still match critical tokens", () => {
    const otp = evaluateTranscript({
      promptText: "Your OTP is 4 8 2 7 1 5, valid for 120 seconds. Please do not share it.",
      language: "en-IN",
      transcript: "Your OTP is four eight two seven one five, valid for one hundred and twenty seconds. Please do not share it.",
    });
    expect(otp.numbersOk).toBe(true);
    expect(otp.criticalTokenAcc).toBe(1);
    expect(otp.wer).toBe(0);

    const time = evaluateTranscript({
      promptText: "Call Dr. Venkataraghavan at Shree Balaji Nursing Home, Coimbatore, before 5:30 p.m.",
      language: "en-IN",
      critical: ["Venkataraghavan", "Shree Balaji", "Coimbatore"],
      transcript: "Call Dr. Venkataraghavan, At Shree Balaji Nursing Home, Coimbatore Before five THIRTY PM.",
    });
    expect(time.numbersOk).toBe(true);
    expect(time.namesOk).toBe(true);
  });

  test("conversation prompts ignore SPEAKER labels in the reference", () => {
    const prompt = "SPEAKER_1: नमस्ते, मैं आपका बिल भेज रहा हूँ।\nSPEAKER_2: कितना है?";
    const r = evaluateTranscript({
      promptText: prompt,
      language: "hi-IN",
      transcript: "नमस्ते, मैं आपका बिल भेज रहा हूँ। कितना है?",
    });
    expect(r.wer).toBe(0);
    expect(r.normalizedReference).not.toContain("speaker_1");
  });
});
