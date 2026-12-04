"use client";

/**
 * ai/asr.ts — 「AI 操作工作台」的语音层（方案 §4「L2」）。
 *
 * 两级方案，两支代码都在：
 *  · **A 级**（推荐）：`MediaRecorder` 录音 → `POST /api/ai/transcribe` → 服务端转发到
 *    OpenAI 兼容的 `/audio/transcriptions`。识别质量好，但要服务端配了 key。
 *  · **B 级**（零配置兜底）：浏览器内建 `webkitSpeechRecognition`（`zh-CN`、连续、中间结果）。
 *
 * ⛔ 可用性必须**实测判定**（`probeAsr()`）——不可用时面板把按钮置灰并写明原因，
 *    不许做成「点了没反应」的灰键静默（本项目经典缺陷）。
 * ⛔ 识别结果只写进输入框，**不自动发送**（方案 §4）。
 */

export interface AsrAvailability {
  /** `getUserMedia` 只在安全上下文（https 或 localhost）可用。 */
  secureContext: boolean;
  /** A 级：能录音（浏览器侧硬件条件）。⚠ 只说"能录"，不代表转写端点存在。 */
  mediaRecorder: boolean;
  /** B 级：有内建识别。 */
  speechRecognition: boolean;
  /** 转写服务是否已由用户显式配好（**默认 false**）。 */
  transcribeConfigured: boolean;
  /** ★ A 级是否真的可用 = 能录音 **且** 转写服务已配（§11.1 回退口径）。 */
  recordingUsable: boolean;
  /** 人可读的可用性结论 —— 面板直接显示这一句。 */
  reason: string;
}

/**
 * ★ 方案 §11.1 的**如实口径**（⛔ 不编造厂商能力）：
 *   默认厂商 DeepSeek 的 OpenAI 兼容面**没有** `/audio/transcriptions` ⇒
 *   A 级录音转写**已回退**，语音只保留 B 级浏览器内建识别。A 级只在用户把
 *   baseUrl 指到确实提供该端点的服务商、并在设置里显式启用后才可用。
 */
export const TRANSCRIBE_FALLBACK_NOTE =
  "A 级录音转写需服务商提供 /audio/transcriptions；当前默认厂商 DeepSeek 未提供 ⇒ 已回退到 B 级浏览器内建识别。";

export interface AsrProbeOptions {
  /** 面板设置里是否已显式启用「录音转写」（默认 false = 回退态）。 */
  transcribeConfigured?: boolean;
}

interface SpeechAlternativeLike {
  transcript: string;
}
interface SpeechResultLike {
  isFinal: boolean;
  0: SpeechAlternativeLike;
  length: number;
}
interface SpeechEventLike {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechResultLike };
}
interface SpeechErrorLike {
  error?: string;
  message?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: SpeechErrorLike) => void) | null;
  onend: (() => void) | null;
}
type SpeechConstructor = new () => SpeechRecognitionLike;
interface WindowWithSpeech extends Window {
  webkitSpeechRecognition?: SpeechConstructor;
  SpeechRecognition?: SpeechConstructor;
}

function speechConstructor(): SpeechConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const holder = window as WindowWithSpeech;
  return holder.SpeechRecognition ?? holder.webkitSpeechRecognition;
}

/** 实测可用性（⛔ 不猜）。`transcribeConfigured` 缺省 = false（= 默认厂商回退态）。 */
export function probeAsr(options: AsrProbeOptions = {}): AsrAvailability {
  const transcribeConfigured = options.transcribeConfigured === true;
  if (typeof window === "undefined") {
    return {
      secureContext: false,
      mediaRecorder: false,
      speechRecognition: false,
      transcribeConfigured,
      recordingUsable: false,
      reason: "服务端渲染阶段没有 window，挂载后再探测。",
    };
  }
  const secureContext = window.isSecureContext === true;
  const mediaRecorder =
    typeof window.MediaRecorder === "function" &&
    typeof navigator.mediaDevices?.getUserMedia === "function";
  const speechRecognition = typeof speechConstructor() === "function";
  const recordingUsable = mediaRecorder && transcribeConfigured;
  let reason: string;
  if (!secureContext) {
    reason = "当前不是安全上下文（需 https 或 localhost）：录音与内建识别都不可用。";
  } else if (recordingUsable && speechRecognition) {
    reason = "两条路都可用：推荐「录音转写」（服务端），内建识别可作零配置兜底。";
  } else if (recordingUsable) {
    reason = "可用「录音转写」（服务端）；本浏览器没有内建识别。";
  } else if (speechRecognition) {
    reason = transcribeConfigured
      ? "只有浏览器内建识别可用（零配置）；录音转写不可用。"
      : `只有浏览器内建识别可用（零配置）。${TRANSCRIBE_FALLBACK_NOTE}`;
  } else if (mediaRecorder) {
    reason = `本浏览器没有内建识别，且${TRANSCRIBE_FALLBACK_NOTE}请换 Chrome/Edge，或手动打字输入。`;
  } else {
    reason = "本浏览器两条路都不可用：请换 Chrome/Edge，或手动打字输入。";
  }
  return { secureContext, mediaRecorder, speechRecognition, transcribeConfigured, recordingUsable, reason };
}

/* ---------------------------------------------------------------- A 级：录音 */

export interface RecordingHandle {
  /** 停止并拿到音频（用户没说话/没收到数据时返回 null）。 */
  stop(): Promise<{ blob: Blob; mime: string } | null>;
  /** 放弃这次录音（不产生请求）。 */
  cancel(): void;
}

export async function startRecording(): Promise<RecordingHandle> {
  if (typeof window === "undefined" || typeof window.MediaRecorder !== "function") {
    throw new Error("本浏览器不支持录音（MediaRecorder 不可用）");
  }
  if (window.isSecureContext !== true) {
    throw new Error("当前不是安全上下文（需 https 或 localhost），浏览器拒绝录音");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks: Blob[] = [];
  const mime = typeof MediaRecorder.isTypeSupported === "function" &&
    MediaRecorder.isTypeSupported("audio/webm")
    ? "audio/webm"
    : "";
  const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  let stopped: ((value: { blob: Blob; mime: string } | null) => void) | null = null;
  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const done = new Promise<{ blob: Blob; mime: string } | null>((resolve) => {
    stopped = resolve;
  });
  const finish = () => {
    stream.getTracks().forEach((track) => track.stop());
    if (!stopped) return;
    const type = recorder.mimeType || mime || "audio/webm";
    stopped(chunks.length > 0 ? { blob: new Blob(chunks, { type }), mime: type } : null);
    stopped = null;
  };
  recorder.onstop = finish;
  recorder.onerror = finish;
  recorder.start();
  return {
    stop: () => {
      if (recorder.state !== "inactive") recorder.stop();
      return done;
    },
    cancel: () => {
      if (recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }
      stream.getTracks().forEach((track) => track.stop());
      if (stopped) {
        stopped(null);
        stopped = null;
      }
    },
  };
}

export interface TranscribeOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  language?: string;
  signal?: AbortSignal;
}

/** 把录音交给服务端代理（`/api/ai/transcribe`），服务端再转发给模型供应商。 */
export async function transcribeAudio(
  blob: Blob,
  fileName: string,
  options: TranscribeOptions = {},
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  try {
    const form = new FormData();
    form.append("file", blob, fileName);
    if (options.model) form.append("model", options.model);
    if (options.language) form.append("language", options.language);
    const headers: Record<string, string> = {};
    if (options.baseUrl) headers["x-ai-base-url"] = options.baseUrl;
    if (options.apiKey) headers["x-ai-api-key"] = options.apiKey;
    /* 相对路径：见 AiPanel 同处的说明（Vite 产物里没有 process） */
    const response = await fetch("/api/ai/transcribe", {
      method: "POST",
      body: form,
      headers,
      signal: options.signal,
    });
    /*
     * 先判 content-type，再取 JSON。
     *
     * 没有后端路由时，静态站点兜底会把未知路径返回成 index.html，
     * `response.json()` 得不到任何有用信息，只能报「HTTP 200 + 解析失败」——
     * 对用户毫无指导意义。这里直接给出「端点未启用」。
     */
    const contentType = response.headers.get("content-type") ?? "";
    if (response.status === 404 || response.status === 405 || !contentType.includes("application/json")) {
      return {
        ok: false,
        error: "转写端点未启用：当前后端没有 /api/ai/transcribe。可改用「内建识别」（浏览器原生，不需要后端）。",
      };
    }
    const payload = (await response.json().catch(() => null)) as
      | { text?: string; error?: string }
      | null;
    if (!response.ok) {
      return { ok: false, error: payload?.error ?? `转写失败（HTTP ${response.status}）` };
    }
    const text = payload?.text ?? "";
    if (!text.trim()) return { ok: false, error: "转写返回了空文本（可能是没听清，或识别模型没配）" };
    return { ok: true, text };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/* -------------------------------------------------- B 级：浏览器内建识别 */

export interface LiveRecognitionHandle {
  stop(): void;
  abort(): void;
}

/**
 * 内建识别（零配置兜底）。中间结果回调给面板写输入框，**不自动发送**。
 * 不可用时返回 `{ok:false, error}`，面板据此把按钮置灰并显示原因。
 */
export function startLiveRecognition(options: {
  onInterim?(text: string): void;
  onFinal?(text: string): void;
  onError?(message: string): void;
  onEnd?(): void;
  lang?: string;
}): { ok: true; handle: LiveRecognitionHandle } | { ok: false; error: string } {
  const Constructor = speechConstructor();
  if (!Constructor) {
    return {
      ok: false,
      error:
        "本浏览器没有内建语音识别（webkitSpeechRecognition 不可用）。可改用「录音转写」，或直接打字。",
    };
  }
  const recognition = new Constructor();
  recognition.lang = options.lang ?? "zh-CN";
  recognition.continuous = true;
  recognition.interimResults = true;
  let finalText = "";
  recognition.onresult = (event) => {
    let interim = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      const text = result?.[0]?.transcript ?? "";
      if (result?.isFinal) finalText += text;
      else interim += text;
    }
    if (interim) options.onInterim?.(interim);
    if (finalText) options.onFinal?.(finalText);
  };
  recognition.onerror = (event) => {
    options.onError?.(event.error ?? event.message ?? "识别出错");
  };
  recognition.onend = () => options.onEnd?.();
  try {
    recognition.start();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  return {
    ok: true,
    handle: {
      stop: () => recognition.stop(),
      abort: () => recognition.abort(),
    },
  };
}

/* ------------------------------------------------------------------- 播报 */

export function ttsAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";
}

/** 回复播报（零配置）。返回 false 表示本环境没有 TTS —— 面板据此隐藏开关。 */
export function speak(text: string, lang = "zh-CN"): boolean {
  if (!ttsAvailable()) return false;
  const plain = text.trim();
  if (!plain) return false;
  const utterance = new SpeechSynthesisUtterance(plain.slice(0, 400));
  utterance.lang = lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined") {
    window.speechSynthesis.cancel();
  }
}
