import { describe, expect, test } from "bun:test";

import { analyzeSamples, analyzeWav, concatWavs, parseWav, writeWavPcm16 } from "./wav";

const SR = 16000;

/** 440 Hz sine at the given amplitude (0..1) for `ms` milliseconds. */
function tone(ms: number, amplitude: number, sampleRate = SR): Int16Array {
  const n = Math.round((ms / 1000) * sampleRate);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * amplitude * 32767);
  }
  return out;
}

function silence(ms: number, sampleRate = SR): Int16Array {
  return new Int16Array(Math.round((ms / 1000) * sampleRate));
}

function join(parts: Int16Array[]): Int16Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Int16Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

describe("parseWav / writeWavPcm16", () => {
  test("round-trips PCM16 samples", () => {
    const samples = join([silence(100), tone(100, 0.5), silence(50)]);
    const wav = writeWavPcm16(samples, SR);
    const parsed = parseWav(wav);
    expect(parsed.sampleRate).toBe(SR);
    expect(parsed.channels).toBe(1);
    expect(parsed.bitsPerSample).toBe(16);
    expect(parsed.samples.length).toBe(samples.length);
    expect(parsed.durationMs).toBeCloseTo(250, 0);
    expect(parsed.samples[Math.round(samples.length / 2)]).toBe(samples[Math.round(samples.length / 2)]);
  });

  test("rejects non-WAV data", () => {
    expect(() => parseWav(new Uint8Array(10))).toThrow();
    expect(() => parseWav(new TextEncoder().encode("not a wav file at all, just some text bytes......"))).toThrow();
  });
});

describe("analyzeWav", () => {
  test("measures leading/trailing silence, peak and duration", () => {
    const wav = writeWavPcm16(join([silence(200), tone(200, 0.5), silence(100)]), SR);
    const a = analyzeWav(wav);
    expect(a.durationMs).toBeCloseTo(500, 0);
    expect(a.leadingSilenceMs).toBeGreaterThanOrEqual(190);
    expect(a.leadingSilenceMs).toBeLessThanOrEqual(220);
    expect(a.trailingSilenceMs).toBeGreaterThanOrEqual(90);
    expect(a.trailingSilenceMs).toBeLessThanOrEqual(120);
    expect(a.peak).toBeGreaterThan(0.45);
    expect(a.peak).toBeLessThanOrEqual(0.52);
    expect(a.clippingPct).toBe(0);
  });

  test("detects clipped samples", () => {
    const clipped = new Int16Array(1000).fill(32767);
    const normal = tone(100, 0.3);
    const a = analyzeSamples(join([clipped, normal]), SR);
    expect(a.clippingPct).toBeGreaterThan(0.5);
    expect(a.clippingPct).toBeLessThan(100);
  });

  test("all-silence clip reports full-length silence", () => {
    const a = analyzeSamples(silence(500), SR);
    expect(a.leadingSilenceMs).toBeCloseTo(500, 0);
    expect(a.trailingSilenceMs).toBeCloseTo(500, 0);
    expect(a.silenceRatioPct).toBe(100);
  });

  test("multi-channel WAV is mixed down to mono", () => {
    // stereo: 8 samples total -> 4 frames
    const buf = new ArrayBuffer(44 + 4 * 2 * 2);
    const v = new DataView(buf);
    const ascii = (off: number, s: string) => {
      for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
    };
    ascii(0, "RIFF");
    v.setUint32(4, 36 + 16, true);
    ascii(8, "WAVE");
    ascii(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, 16000, true);
    v.setUint32(28, 16000 * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    ascii(36, "data");
    v.setUint32(40, 16, true);
    const left = [1000, 1000, 1000, 1000];
    const right = [3000, 3000, 3000, 3000];
    for (let i = 0; i < 4; i++) {
      v.setInt16(44 + i * 4, left[i]!, true);
      v.setInt16(44 + i * 4 + 2, right[i]!, true);
    }
    const p = parseWav(new Uint8Array(buf));
    expect(p.channels).toBe(2);
    expect(p.samples.length).toBe(4);
    expect(Array.from(p.samples)).toEqual([2000, 2000, 2000, 2000]);
  });
});

describe("concatWavs", () => {
  test("concatenates clips and reports per-turn durations", () => {
    const a = writeWavPcm16(tone(100, 0.4), SR);
    const b = writeWavPcm16(tone(200, 0.4), SR);
    const { wav, sampleRate, turnDurationsMs } = concatWavs([a, b]);
    expect(sampleRate).toBe(SR);
    expect(turnDurationsMs.length).toBe(2);
    expect(turnDurationsMs[0]).toBeCloseTo(100, 0);
    expect(turnDurationsMs[1]).toBeCloseTo(200, 0);
    expect(parseWav(wav).durationMs).toBeCloseTo(300, 0);
  });

  test("throws on sample rate mismatch", () => {
    const a = writeWavPcm16(tone(50, 0.3, 16000), 16000);
    const b = writeWavPcm16(tone(50, 0.3, 24000), 24000);
    expect(() => concatWavs([a, b])).toThrow();
  });
});
