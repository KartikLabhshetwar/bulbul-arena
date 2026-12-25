import { describe, expect, test } from "bun:test";

import { extractCriticalTokens, matchCriticalTokens } from "./critical";

const hindiBill = "आपका ₹2,549 का बिल 15 दिसंबर 2026 तक जमा करें।";

describe("extractCriticalTokens", () => {
  test("extracts amount, date numbers from a Hindi bill prompt", () => {
    const specs = extractCriticalTokens({ text: hindiBill, language: "hi-IN" });
    const kinds = specs.map((s) => `${s.kind}:${s.normalized}`);
    expect(kinds).toContain("amount:2549");
    expect(kinds).toContain("number:15");
    expect(kinds).toContain("number:2026");
  });

  test("extracts OTP digit group as one token", () => {
    const specs = extractCriticalTokens({
      text: "Your OTP is 4 8 2 7 1 5, valid for 120 seconds. Please do not share it.",
      language: "en-IN",
    });
    expect(specs.some((s) => s.kind === "otp" && s.normalized === "482715")).toBe(true);
    expect(specs.some((s) => s.kind === "number" && s.normalized === "120")).toBe(true);
    // English-India prompts do not mine every Latin word
    expect(specs.some((s) => s.kind === "latin")).toBe(false);
  });

  test("code-mix prompts mine Latin words as critical", () => {
    const specs = extractCriticalTokens({
      text: "भाई, आज का payment ₹1,250 हो गया है, please confirm कर दो।",
      language: "hi-IN",
    });
    const latin = specs.filter((s) => s.kind === "latin").map((s) => s.normalized);
    expect(latin).toEqual(expect.arrayContaining(["payment", "please", "confirm"]));
    expect(specs.some((s) => s.kind === "amount" && s.normalized === "1250")).toBe(true);
  });

  test("explicit critical terms become name tokens", () => {
    const specs = extractCriticalTokens({
      text: "Call Dr. Venkataraghavan at Shree Balaji Nursing Home, Coimbatore.",
      language: "en-IN",
      critical: ["Venkataraghavan", "Shree Balaji", "Coimbatore"],
    });
    const names = specs.filter((s) => s.kind === "name").map((s) => s.normalized);
    expect(names).toEqual(["venkataraghavan", "shree balaji", "coimbatore"]);
  });
});

describe("matchCriticalTokens", () => {
  test("all found when transcript matches", () => {
    const specs = extractCriticalTokens({ text: hindiBill, language: "hi-IN" });
    const res = matchCriticalTokens(specs, "आपका rs 2549 का बिल 15 दिसंबर 2026 तक जमा करें");
    expect(res.numbersOk).toBe(true);
    expect(res.accuracy).toBe(1);
  });

  test("wrong amount fails numbersOk", () => {
    const specs = extractCriticalTokens({ text: hindiBill, language: "hi-IN" });
    const res = matchCriticalTokens(specs, "आपका rs 2540 का बिल 15 दिसंबर 2026 तक जमा करें");
    expect(res.numbersOk).toBe(false);
    expect(res.tokens.find((t) => t.kind === "amount")?.found).toBe(false);
  });

  test("OTP matches even when transcript removes spacing", () => {
    const specs = extractCriticalTokens({
      text: "Your OTP is 4 8 2 7 1 5, valid for 120 seconds.",
      language: "en-IN",
    });
    const res = matchCriticalTokens(specs, "your otp is 482715 valid for 120 seconds");
    expect(res.numbersOk).toBe(true);
  });

  test("Indic name substring matches inflected ASR output", () => {
    const specs = extractCriticalTokens({
      text: "டாக்டர் வெங்கடராகவன், ஸ்ரீ பாலாஜி நர்சிங் ஹோம், கோயம்புத்தூரில் இருந்து பேசுகிறார்.",
      language: "ta-IN",
      critical: ["வெங்கடராகவன்", "கோயம்புத்தூர"],
    });
    const res = matchCriticalTokens(specs, "டாக்டர் வெங்கடராகவன் ஸ்ரீ பாலாஜி நர்சிங் ஹோம் கோயம்புத்தூரில் இருந்து பேசுகிறார்");
    expect(res.namesOk).toBe(true);
  });

  test("missing name fails namesOk", () => {
    const specs = extractCriticalTokens({
      text: "डॉ. वेंकटराघवन श्री बालाजी नर्सिंग होम, कोयंबटूर से बात कर रहे हैं।",
      language: "hi-IN",
      critical: ["वेंकटराघवन", "कोयंबटूर"],
    });
    const res = matchCriticalTokens(specs, "डॉक्टर श्री बालाजी नर्सिंग होम कोयंबटूर से बात कर रहे हैं");
    expect(res.namesOk).toBe(false);
  });

  test("fuzzy name match tolerates transliteration variants", () => {
    const specs = extractCriticalTokens({
      text: "திருமதி லட்சுமி நாராயணன், திருச்சிராப்பள்ளியில் இருந்து வருகிறார்.",
      language: "ta-IN",
      critical: ["லட்சுமி நாராயணன்", "திருச்சிராப்பள்ளி"],
    });
    const res = matchCriticalTokens(
      specs,
      "திருமதி லக்ஷ்மி நாராயணன் திருச்சிராப்பள்ளியில் இருந்து வருகிறார்",
    );
    expect(res.namesOk).toBe(true);
  });

  test("null groups when prompt has no such tokens", () => {
    const specs = extractCriticalTokens({ text: "Hello there", language: "en-IN" });
    const res = matchCriticalTokens(specs, "hello there");
    expect(res.numbersOk).toBeNull();
    expect(res.namesOk).toBeNull();
  });
});
