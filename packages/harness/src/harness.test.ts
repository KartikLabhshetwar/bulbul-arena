import { describe, expect, test } from "bun:test";

import { buildJudgeMessages, parseJudgeJson } from "./bugcards";
import { median, resolveSttMode, runIdFor, type SynthesisParams } from "./run";
import { resultsToCsv, bugCardsToMarkdown, type ResultRow } from "./reports";
import { chatCompletion, synthesizeSpeech, transcribeSpeech, SarvamHttpError } from "./sarvam";

describe("runIdFor", () => {
  const params: SynthesisParams = {
    speechSampleRate: 22050,
    temperature: 0.6,
    pace: 1,
    pitch: 0,
    loudness: 1,
    enablePreprocessing: false,
  };

  test("is deterministic and sensitive to every input", () => {
    const id1 = runIdFor("NM-HI-001", "bulbul:v4-pro", "aparna_hi_customer", params);
    const id2 = runIdFor("NM-HI-001", "bulbul:v4-pro", "aparna_hi_customer", params);
    expect(id1).toBe(id2);
    expect(id1.length).toBe(12);
    expect(runIdFor("NM-HI-001", "bulbul:v4-flash", "aparna_hi_customer", params)).not.toBe(id1);
    expect(runIdFor("NM-HI-001", "bulbul:v4-pro", "shubh_hi_ecomm", params)).not.toBe(id1);
    expect(runIdFor("NM-HI-001", "bulbul:v4-pro", "aparna_hi_customer", { ...params, pace: 1.2 })).not.toBe(id1);
  });
});

describe("resolveSttMode", () => {
  test("auto: en-IN transcribe, pure Indic transcribe, code-mixed Indic codemix", () => {
    expect(resolveSttMode("auto", "hi-IN", "भाई, आज का payment ₹1,250 हो गया है, please confirm कर दो।")).toBe("codemix");
    expect(resolveSttMode("auto", "ta-IN", "Anna, இன்றைய payment ₹850 done ஆயிடுச்சு, please confirm பண்ணுங்க.")).toBe("codemix");
    expect(resolveSttMode("auto", "hi-IN", "आपका ₹2,549 का बिल 15 दिसंबर 2026 तक जमा करें।")).toBe("transcribe");
    expect(resolveSttMode("auto", "ta-IN", "உங்கள் ₹2,549 கட்டணம் 15 டிசம்பர் 2026 க்குள் செலுத்தவும்.")).toBe("transcribe");
    expect(resolveSttMode("auto", "en-IN", "Bro, please check my order, aaj aa raha hai kya?")).toBe("transcribe");
    // SPEAKER labels do not count as Latin content
    expect(resolveSttMode("auto", "hi-IN", "SPEAKER_1: नमस्ते\nSPEAKER_2: कितना है?")).toBe("transcribe");
    // control tags do not count as Latin content either
    expect(resolveSttMode("auto", "hi-IN", "मैंने कहा <whisper> शांत रहो")).toBe("transcribe");
  });

  test("explicit mode overrides auto", () => {
    expect(resolveSttMode("codemix", "en-IN", "Hello there")).toBe("codemix");
    expect(resolveSttMode("verbatim", "hi-IN", "नमस्ते")).toBe("verbatim");
  });
});

describe("median", () => {
  test("odd and even lists", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("parseJudgeJson / buildJudgeMessages", () => {
  test("extracts JSON from fenced or noisy output", () => {
    const p = parseJudgeJson('Sure! ```json\n{"title":"Bad date","explanation":"15 dropped","suggested_fix":"normalise"}\n```');
    expect(p).toEqual({ title: "Bad date", explanation: "15 dropped", suggestedFix: "normalise" });
    expect(parseJudgeJson("no json here")).toEqual({});
    expect(parseJudgeJson("{broken")).toEqual({});
  });

  test("judge messages include the prompt, transcript and flags", () => {
    const msgs = buildJudgeMessages({
      promptText: "₹2,549 due",
      transcript: "₹2,540 due",
      flags: ["wrong_number"],
      modelId: "bulbul:v4-pro",
      voice: "shubh",
      language: "hi-IN",
      wer: 0.2,
      numbersOk: false,
      namesOk: null,
    });
    expect(msgs.length).toBe(2);
    expect(msgs[0]?.content).toContain("STRICT JSON");
    expect(msgs[1]?.content).toContain("₹2,549 due");
    expect(msgs[1]?.content).toContain("wrong_number");
  });
});

describe("reports", () => {
  test("CSV escapes quotes, commas and newlines", () => {
    const row: ResultRow = {
      runId: "abc123",
      promptId: "NM-HI-001",
      category: "numbers-money",
      language: "hi-IN",
      useCase: "billing",
      model: "bulbul:v4-pro",
      voice: "aparna_hi_customer",
      wer: 0.1,
      cer: 0.05,
      criticalTokenAcc: 0.5,
      numbersOk: false,
      namesOk: null,
      tagLeak: null,
      leadingSilenceMs: 120,
      clippingPct: 0,
      durationDriftPct: 2.5,
      score: 78.2,
      latencyMs: 900,
      durationMs: 4000,
      transcript: 'he said "₹2,549"\nnext line',
    };
    const csv = resultsToCsv([row]);
    const lines = csv.split("\n");
    expect(lines[0]).toContain("run_id,prompt_id");
    expect(csv).toContain('"he said ""₹2,549""');
    // one logical row = 2 physical lines because the transcript contains a newline
    expect(lines.length).toBe(4);
  });

  test("markdown renders bug cards and an empty state", () => {
    expect(bugCardsToMarkdown([], new Map())).toContain("No flagged runs");
    const md = bugCardsToMarkdown(
      [
        {
          bugId: "BUG-abc",
          title: "Number misread",
          severity: "P0",
          category: "numbers-money",
          language: "hi-IN",
          promptId: "NM-HI-001",
          runId: "abc",
          expected: "₹2,549",
          actual: "Transcript: ₹2,540",
          suggestedFix: "normalise",
          status: "open",
          createdAt: "2026-12-25T00:00:00.000Z",
        },
      ],
      new Map([
        [
          "NM-HI-001",
          {
            promptId: "NM-HI-001",
            category: "numbers-money",
            language: "hi-IN",
            useCase: "billing",
            text: "₹2,549 due",
            tagsJson: "[]",
            criticalJson: "[]",
            difficulty: 1,
            notes: null,
          },
        ],
      ]),
    );
    expect(md).toContain("BUG-abc · P0 · Number misread");
    expect(md).toContain("₹2,549 due");
  });
});

describe("sarvam client (mocked fetch)", () => {
  const cfg = { apiKey: "test-key", baseUrl: "https://api.sarvam.ai", requestTimeoutMs: 5000 };

  test("synthesizeSpeech posts the expected body and decodes base64 audio", async () => {
    const originalFetch = globalThis.fetch;
    let seenUrl = "";
    let seenBody: Record<string, unknown> = {};
    let seenHeaders: Record<string, string> = {};
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      seenUrl = String(input);
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      seenBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(JSON.stringify({ request_id: "r1", audios: [Buffer.from("RIFFfake").toString("base64")] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    try {
      const res = await synthesizeSpeech(cfg, {
        text: "नमस्ते",
        languageCode: "hi-IN",
        model: "bulbul:v4-pro",
        speaker: "aparna_hi_customer",
        speechSampleRate: 24000,
      });
      expect(seenUrl).toBe("https://api.sarvam.ai/text-to-speech");
      expect(seenHeaders["api-subscription-key"]).toBe("test-key");
      expect(seenBody.text).toBe("नमस्ते");
      expect(seenBody.language_code).toBe("hi-IN");
      expect(seenBody.model).toBe("bulbul:v4-pro");
      expect(seenBody.speaker).toBe("aparna_hi_customer");
      expect(seenBody.speech_sample_rate).toBe(24000);
      expect(seenBody.enable_preprocessing).toBe(false);
      expect(Buffer.from(res.audio).toString()).toBe("RIFFfake");
      expect(res.requestId).toBe("r1");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("missing audios and HTTP errors throw meaningful errors", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ request_id: "x" }), { status: 200 })) as unknown as typeof fetch;
    try {
      await expect(
        synthesizeSpeech(cfg, { text: "hi", languageCode: "hi-IN", model: "bulbul:v3" }),
      ).rejects.toThrow(/no audios/);
    } finally {
      globalThis.fetch = originalFetch;
    }

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "bad speaker" } }), { status: 400 })) as unknown as typeof fetch;
    try {
      await expect(
        synthesizeSpeech(cfg, { text: "hi", languageCode: "hi-IN", model: "bulbul:v3" }),
      ).rejects.toBeInstanceOf(SarvamHttpError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("transcribeSpeech sends multipart with keyterms JSON", async () => {
    const originalFetch = globalThis.fetch;
    let form: FormData | null = null;
    globalThis.fetch = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      form = init?.body as FormData;
      return new Response(JSON.stringify({ transcript: "नमस्ते", language_code: "hi-IN" }), { status: 200 });
    }) as unknown as typeof fetch;
    try {
      const res = await transcribeSpeech(cfg, {
        audio: new Uint8Array([1, 2, 3]),
        model: "saaras:v4",
        languageCode: "hi-IN",
        keyterms: ["वेंकटराघवन", "payment"],
      });
      expect(res.transcript).toBe("नमस्ते");
      expect(form).not.toBeNull();
      expect(form!.get("model")).toBe("saaras:v4");
      expect(form!.get("language_code")).toBe("hi-IN");
      expect(form!.get("mode")).toBe("transcribe");
      expect(JSON.parse(String(form!.get("keyterms")))).toEqual(["वेंकटराघवन", "payment"]);
      expect(form!.get("file")).toBeInstanceOf(Blob);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("chatCompletion returns message content", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 })) as unknown as typeof fetch;
    try {
      const res = await chatCompletion(cfg, {
        model: "sarvam-105b",
        messages: [{ role: "user", content: "hi" }],
        maxTokens: 10,
      });
      expect(res.content).toBe("ok");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
