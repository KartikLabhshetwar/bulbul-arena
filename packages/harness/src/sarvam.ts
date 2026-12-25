/**
 * Sarvam API client for the harness: Bulbul TTS, Saaras STT and Sarvam 105B chat.
 * Request/response shapes follow docs.sarvam.ai/api (see docs/ARCHITECTURE.md §8).
 */

export interface SarvamClientConfig {
  apiKey: string;
  baseUrl: string;
  requestTimeoutMs: number;
}

export class SarvamHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "SarvamHttpError";
    this.status = status;
  }
}

async function retryOnTransient<T>(fn: () => Promise<T>, attempts = 3, baseDelayMs = 600): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err instanceof SarvamHttpError ? err.status : undefined;
      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt === attempts - 1) throw err;
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, baseDelayMs * 2 ** attempt);
      await promise;
    }
  }
  throw lastError;
}

async function postJson<T>(cfg: SarvamClientConfig, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "api-subscription-key": cfg.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(cfg.requestTimeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new SarvamHttpError(res.status, `Sarvam ${path} failed (${res.status}): ${text.slice(0, 400)}`);
  }
  return (await res.json()) as T;
}

export interface TtsRequest {
  text: string;
  languageCode: string;
  model: string;
  speaker?: string;
  pace?: number;
  pitch?: number;
  loudness?: number;
  temperature?: number;
  speechSampleRate?: number;
  enablePreprocessing?: boolean;
}

export interface TtsResult {
  audio: Uint8Array;
  requestId?: string;
  latencyMs: number;
}

export async function synthesizeSpeech(cfg: SarvamClientConfig, req: TtsRequest): Promise<TtsResult> {
  const started = performance.now();
  const body = {
    text: req.text,
    language_code: req.languageCode,
    model: req.model,
    ...(req.speaker ? { speaker: req.speaker } : {}),
    pace: req.pace ?? 1.0,
    pitch: req.pitch ?? 0.0,
    loudness: req.loudness ?? 1.0,
    temperature: req.temperature ?? 0.6,
    speech_sample_rate: req.speechSampleRate ?? 22050,
    output_audio_codec: "wav",
    enable_preprocessing: req.enablePreprocessing ?? false,
  };
  const data = await retryOnTransient(() =>
    postJson<{ request_id?: string; audios?: string[] }>(cfg, "/text-to-speech", body),
  );
  const b64 = data.audios?.[0];
  if (!b64) throw new Error("Sarvam TTS returned no audios");
  const audio = new Uint8Array(Buffer.from(b64, "base64"));
  return { audio, requestId: data.request_id, latencyMs: Math.round(performance.now() - started) };
}

export interface SttRequest {
  audio: Uint8Array;
  model: string;
  languageCode: string;
  mode?: "transcribe" | "translate" | "verbatim" | "translit" | "codemix";
  keyterms?: string[];
}

export async function transcribeSpeech(
  cfg: SarvamClientConfig,
  req: SttRequest,
): Promise<{ transcript: string; languageCode?: string; latencyMs: number }> {
  const started = performance.now();
  const data = await retryOnTransient(async () => {
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(req.audio)], { type: "audio/wav" }), "clip.wav");
    form.set("model", req.model);
    form.set("language_code", req.languageCode);
    form.set("mode", req.mode ?? "transcribe");
    // Sarvam docs: keyterms is only supported by saaras:v4
    if (req.keyterms && req.keyterms.length > 0 && /v4\b/.test(req.model)) {
      form.set("keyterms", JSON.stringify(req.keyterms.slice(0, 50)));
    }
    const res = await fetch(`${cfg.baseUrl}/speech-to-text`, {
      method: "POST",
      headers: { "api-subscription-key": cfg.apiKey },
      body: form,
      signal: AbortSignal.timeout(cfg.requestTimeoutMs),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new SarvamHttpError(res.status, `Sarvam /speech-to-text failed (${res.status}): ${text.slice(0, 400)}`);
    }
    return (await res.json()) as { transcript?: string; language_code?: string };
  });
  if (typeof data.transcript !== "string") throw new Error("Sarvam STT response is missing `transcript`");
  return {
    transcript: data.transcript,
    languageCode: data.language_code,
    latencyMs: Math.round(performance.now() - started),
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function chatCompletion(
  cfg: SarvamClientConfig,
  req: { model: string; messages: ChatMessage[]; temperature?: number; maxTokens?: number },
): Promise<{ content: string; latencyMs: number }> {
  const started = performance.now();
  const data = await retryOnTransient(() =>
    postJson<{ choices?: { message?: { content?: string | null } }[] }>(cfg, "/v2/chat/completions", {
      model: req.model,
      messages: req.messages,
      temperature: req.temperature ?? 0.2,
      max_tokens: req.maxTokens ?? 800,
    }),
  );
  const content = data.choices?.[0]?.message?.content ?? "";
  return { content, latencyMs: Math.round(performance.now() - started) };
}
