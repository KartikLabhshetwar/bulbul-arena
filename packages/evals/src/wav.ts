/**
 * Minimal WAV (16-bit PCM) reader + signal checks — no external tools,
 * so every metric is unit-testable and reproducible.
 */

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Mono mixdown of the samples. */
  samples: Int16Array;
  durationMs: number;
}

export interface WavAnalysisOptions {
  /** Frame size for silence detection. Default 10 ms. */
  frameMs?: number;
  /** Frame RMS (dBFS) below which a frame counts as silence. Default -40 dBFS. */
  silenceThresholdDb?: number;
  /** |sample| / 32768 at or above which a sample counts as clipped. Default 0.999. */
  clipLevel?: number;
}

export interface WavAnalysis {
  sampleRate: number;
  channels: number;
  durationMs: number;
  /** Peak amplitude, 0..1. */
  peak: number;
  /** Overall RMS amplitude, 0..1. */
  rms: number;
  rmsDb: number;
  /** % of mono samples at/above clipLevel. */
  clippingPct: number;
  leadingSilenceMs: number;
  trailingSilenceMs: number;
  /** % of frames below the silence threshold. */
  silenceRatioPct: number;
}

const readAscii = (view: DataView, offset: number, len: number): string => {
  let s = "";
  for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
  return s;
};

export function parseWav(bytes: Uint8Array): WavInfo {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const view = new DataView(buf);
  if (view.byteLength < 44) throw new Error("WAV too short");
  if (readAscii(view, 0, 4) !== "RIFF" || readAscii(view, 8, 4) !== "WAVE") {
    throw new Error("Not a RIFF/WAVE file");
  }

  let fmt: { audioFormat: number; channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let dataOffset = -1;
  let dataSize = 0;
  let off = 12;
  while (off + 8 <= view.byteLength) {
    const id = readAscii(view, off, 4);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt ") {
      fmt = {
        audioFormat: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      dataOffset = body;
      dataSize = Math.min(size, view.byteLength - body);
      break;
    }
    off = body + size + (size % 2);
  }

  if (!fmt) throw new Error("WAV missing fmt chunk");
  if (dataOffset < 0) throw new Error("WAV missing data chunk");
  if (fmt.audioFormat !== 1) throw new Error(`Unsupported WAV audio format ${fmt.audioFormat} (expected PCM=1)`);
  if (fmt.bitsPerSample !== 16) throw new Error(`Unsupported WAV bit depth ${fmt.bitsPerSample} (expected 16)`);
  if (fmt.channels < 1) throw new Error("WAV has no channels");

  const frames = Math.floor(dataSize / (2 * fmt.channels));
  const samples = new Int16Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let c = 0; c < fmt.channels; c++) {
      sum += view.getInt16(dataOffset + (f * fmt.channels + c) * 2, true);
    }
    samples[f] = Math.round(sum / fmt.channels);
  }

  return {
    sampleRate: fmt.sampleRate,
    channels: fmt.channels,
    bitsPerSample: fmt.bitsPerSample,
    samples,
    durationMs: fmt.sampleRate > 0 ? (frames / fmt.sampleRate) * 1000 : 0,
  };
}

export function analyzeWav(bytes: Uint8Array, opts: WavAnalysisOptions = {}): WavAnalysis {
  const wav = parseWav(bytes);
  return analyzeSamples(wav.samples, wav.sampleRate, wav.channels, opts);
}

export function analyzeSamples(
  samples: Int16Array,
  sampleRate: number,
  channels = 1,
  opts: WavAnalysisOptions = {},
): WavAnalysis {
  const frameMs = opts.frameMs ?? 10;
  const silenceThresholdDb = opts.silenceThresholdDb ?? -40;
  const clipLevel = opts.clipLevel ?? 0.999;
  const clipInt = clipLevel * 32768;

  const frameLen = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const frames = Math.max(1, Math.ceil(samples.length / frameLen));

  let peak = 0;
  let sumSq = 0;
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]!);
    if (a > peak) peak = a;
    if (a >= clipInt) clipped++;
    const x = samples[i]! / 32768;
    sumSq += x * x;
  }

  const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;
  const rmsDb = 20 * Math.log10(Math.max(rms, 1e-9));
  const thresholdLinear = 10 ** (silenceThresholdDb / 20);

  const frameRms: number[] = new Array<number>(frames);
  for (let f = 0; f < frames; f++) {
    const start = f * frameLen;
    const end = Math.min(samples.length, start + frameLen);
    let acc = 0;
    for (let i = start; i < end; i++) {
      const x = samples[i]! / 32768;
      acc += x * x;
    }
    const n = Math.max(1, end - start);
    frameRms[f] = Math.sqrt(acc / n);
  }

  let firstVoiced = -1;
  let lastVoiced = -1;
  let silentFrames = 0;
  for (let f = 0; f < frames; f++) {
    if (frameRms[f]! >= thresholdLinear) {
      if (firstVoiced < 0) firstVoiced = f;
      lastVoiced = f;
    } else {
      silentFrames++;
    }
  }

  const durationMs = sampleRate > 0 ? (samples.length / sampleRate) * 1000 : 0;
  let leadingSilenceMs: number;
  let trailingSilenceMs: number;
  if (firstVoiced < 0) {
    leadingSilenceMs = durationMs;
    trailingSilenceMs = durationMs;
  } else {
    leadingSilenceMs = (firstVoiced * frameLen * 1000) / sampleRate;
    const trailingFrames = frames - 1 - lastVoiced;
    trailingSilenceMs = (trailingFrames * frameLen * 1000) / sampleRate;
  }

  return {
    sampleRate,
    channels,
    durationMs,
    peak: peak / 32768,
    rms,
    rmsDb,
    clippingPct: samples.length > 0 ? (clipped / samples.length) * 100 : 0,
    leadingSilenceMs,
    trailingSilenceMs,
    silenceRatioPct: (silentFrames / frames) * 100,
  };
}

/** Encode mono 16-bit PCM samples as a WAV file. */
export function writeWavPcm16(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeAscii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i]!, true);
  }
  return new Uint8Array(buf);
}

/** Concatenate multiple PCM16 WAV clips (same sample rate, any channel count). */
export function concatWavs(clips: Uint8Array[]): { wav: Uint8Array; sampleRate: number; turnDurationsMs: number[] } {
  if (clips.length === 0) throw new Error("concatWavs: no clips");
  const parsed = clips.map((c) => parseWav(c));
  const sampleRate = parsed[0]!.sampleRate;
  let total = 0;
  for (const p of parsed) {
    if (p.sampleRate !== sampleRate) throw new Error("concatWavs: sample rate mismatch");
    total += p.samples.length;
  }
  const merged = new Int16Array(total);
  let cursor = 0;
  const turnDurationsMs: number[] = [];
  for (const p of parsed) {
    merged.set(p.samples, cursor);
    cursor += p.samples.length;
    turnDurationsMs.push(p.durationMs);
  }
  return { wav: writeWavPcm16(merged, sampleRate), sampleRate, turnDurationsMs };
}
