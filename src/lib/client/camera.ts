"use client";

import { createMouthProbe, extractLipFrame, LIPS_INNER, LIPS_OUTER, type Detection, type MouthProbe } from "../lipFeatures";
import { createLandmarker, MEDIAPIPE_FILES } from "./landmarker";
import type { TrackerRequest, TrackerResponse } from "./lips.worker";

// Камера, микрофон и трекинг губ. Поток запрашивается один раз после согласия и переиспользуется.

let stream: MediaStream | null = null;
let audioCtx: AudioContext | null = null;

export async function requestStream(): Promise<MediaStream> {
  if (stream && stream.getTracks().every((t) => t.readyState === "live")) return stream;
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 30 } },
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  // iOS разрешает AudioContext только после жеста — вызываем из обработчика кнопки.
  getAudioContext();
  return stream;
}

export function currentStream() {
  return stream && stream.getTracks().every((t) => t.readyState === "live") ? stream : null;
}

export function stopStream() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

export function pickVideoMime(): string {
  const options = [
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return options.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

export function pickAudioMime(): string {
  const options = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
  return options.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

// --- MediaPipe ---
// Трекинг идёт в Web Worker: модель на GPU через OffscreenCanvas (или CPU), главный поток только отдаёт кадры.
// Нет воркера или OffscreenCanvas (Safari < 17) — тот же код в главном потоке.

const MP_BASE = "/mediapipe";

export interface Tracker {
  kind: "worker" | "main";
  /** Кадр видео → признаки губ; ms — сколько считала модель с признаками. */
  detect(video: HTMLVideoElement, ts: number): Promise<{ d: Detection | null; ms: number }>;
}

let tracker: Promise<Tracker> | null = null;
let workerTracker: Promise<Tracker> | null = null;

/** Как MediaPipe решает, можно ли рисовать в OffscreenCanvas: Safari — только с 17-й версии. Плюс нужен VideoFrame. */
function workerCapable() {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof VideoFrame === "undefined") return false;
  const ua = navigator.userAgent;
  if (!ua.includes("Safari") || ua.includes("Chrome")) return true;
  const v = ua.match(/Version\/(\d+).*Safari/);
  return !!v && Number(v[1]) >= 17;
}

/** Ответ воркера дольше этого — кадр считаем потерянным, чтобы цикл трекинга не встал. */
const FRAME_TIMEOUT_MS = 2000;

function startWorker(): Promise<Tracker> {
  return new Promise((resolve, reject) => {
    // Классический воркер (Turbopack грузит его чанки через importScripts): так же MediaPipe грузит свой wasm-загрузчик.
    const worker = new Worker(new URL("./lips.worker.ts", import.meta.url));
    type Result = { d: Detection | null; ms: number; failed?: boolean };
    const waiting = new Map<number, (r: Result) => void>();
    let seq = 0;
    let ready = false;
    let dead = false;
    let bitmaps = false;
    let failures = 0;
    let main: Promise<Tracker> | null = null;
    const settle = (id: number, r: Result) => {
      waiting.get(id)?.(r);
      waiting.delete(id);
    };
    const fail = (message: string) => {
      worker.terminate();
      if (!ready) return reject(new Error(message));
      // Воркер упал на ходу (например, потерян контекст GPU): отпускаем ждущие кадры, следующий экран поднимет трекер заново.
      dead = true;
      for (const id of [...waiting.keys()]) settle(id, { d: null, ms: 0 });
      tracker = workerTracker = null;
    };
    worker.onmessage = (e: MessageEvent<TrackerResponse>) => {
      const m = e.data;
      if (m.type === "result") settle(m.id, { d: m.d, ms: m.ms, failed: m.failed });
      else if (m.type === "error") fail(m.message);
      else {
        ready = true;
        resolve({
          get kind() {
            return main ? "main" : "worker";
          },
          async detect(video, ts) {
            if (main) return (await main).detect(video, ts);
            if (dead) return { d: null, ms: 0 };
            // Кадр передаём без копирования. VideoFrame даёт те же пиксели рта, что и <video> в главном потоке;
            // если браузер не умеет создать или передать его, переходим на ImageBitmap (признаки рта чуть иначе сглажены).
            let image: VideoFrame | ImageBitmap | null = null;
            const id = ++seq;
            const done = new Promise<Result>((r) => waiting.set(id, r));
            try {
              image = bitmaps ? await createImageBitmap(video) : new VideoFrame(video);
              worker.postMessage({ type: "frame", id, ts, image } satisfies TrackerRequest, [image]);
            } catch {
              image?.close();
              bitmaps = true;
              settle(id, { d: null, ms: 0 });
            }
            setTimeout(() => settle(id, { d: null, ms: FRAME_TIMEOUT_MS }), FRAME_TIMEOUT_MS);
            const r = await done;
            // Модель в воркере не принимает кадр (так бывает, если браузер не умеет VideoFrame в WebGL):
            // три сбоя подряд — переходим на ImageBitmap, ещё три — на главный поток.
            failures = r.failed ? failures + 1 : 0;
            if (failures >= 3) {
              failures = 0;
              if (!bitmaps) bitmaps = true;
              else {
                main = mainTracker();
                main.catch(() => undefined);
                worker.terminate();
              }
            }
            return { d: r.d, ms: r.ms };
          },
        });
      }
    };
    worker.onerror = (e) => fail(e.message || "worker");
    worker.postMessage({ type: "init", base: new URL(MP_BASE, location.href).href } satisfies TrackerRequest);
  });
}

function loadWorkerTracker(): Promise<Tracker> {
  workerTracker ??= workerCapable() ? startWorker() : Promise.reject(new Error("no worker"));
  return workerTracker;
}

/** Трекер губ (один на вкладку). Сначала воркер, при сбое — главный поток. */
export function loadTracker(): Promise<Tracker> {
  if (!tracker) {
    tracker = loadWorkerTracker().catch(() => mainTracker());
    tracker.catch(() => (tracker = null));
  }
  return tracker;
}

/**
 * Предзагрузка на экране согласия, до запроса доступа: модель и wasm качаются, компилируются и прогреваются
 * в воркере заранее, чтобы превью камеры не замирало на инициализации. Без воркера только кладём файлы
 * в HTTP-кеш: инициализация в главном потоке подвесила бы экран согласия, она начнётся по кнопке.
 */
export function preloadTracker() {
  if (workerCapable()) {
    void loadWorkerTracker().catch(() => undefined);
    return;
  }
  for (const f of MEDIAPIPE_FILES) void fetch(`${MP_BASE}/${f}`).catch(() => undefined);
}

// Запасной путь: MediaPipe в главном потоке.

async function mainTracker(): Promise<Tracker> {
  const { landmarker: lm } = await createLandmarker(MP_BASE);
  let probe: MouthProbe | null | undefined;
  return {
    kind: "main",
    async detect(video, ts) {
      const t = performance.now();
      const res = lm.detectForVideo(video, ts);
      if (probe === undefined) probe = createMouthProbe();
      const d = extractLipFrame(res, { image: video, width: video.videoWidth, height: video.videoHeight, probe });
      return { d, ms: performance.now() - t };
    },
  };
}

export { LIPS_INNER, LIPS_OUTER, type Detection } from "../lipFeatures";

/** Рисует контур губ. Координаты нормализованы к кадру видео; fit — как видео вписано в canvas (object-cover). */
export function drawLips(
  ctx: CanvasRenderingContext2D,
  lips: number[],
  fit: { sx: number; sy: number; ox: number; oy: number; mirror: boolean; width: number },
  color: string,
) {
  const pt = (k: number): [number, number] => {
    const x = lips[k * 2] * fit.sx + fit.ox;
    return [fit.mirror ? fit.width - x : x, lips[k * 2 + 1] * fit.sy + fit.oy];
  };
  const loop = (from: number, n: number, dots: boolean) => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const [x, y] = pt(from + (i % n));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (dots) {
      for (let i = 0; i < n; i += 2) {
        const [x, y] = pt(from + i);
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  loop(0, LIPS_OUTER.length, true);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.6;
  loop(LIPS_OUTER.length, LIPS_INNER.length, false);
  ctx.globalAlpha = 1;
}

/** Параметры object-cover для видео внутри canvas. */
export function coverFit(vw: number, vh: number, cw: number, ch: number, mirror: boolean) {
  const scale = Math.max(cw / vw, ch / vh);
  const w = vw * scale;
  const h = vh * scale;
  return { sx: w, sy: h, ox: (cw - w) / 2, oy: (ch - h) / 2, mirror, width: cw };
}

export function lipsCenter(lips: number[]): { x: number; y: number; w: number } {
  const n = LIPS_OUTER.length;
  let minX = 1,
    maxX = 0,
    sy = 0;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, lips[i * 2]);
    maxX = Math.max(maxX, lips[i * 2]);
    sy += lips[i * 2 + 1];
  }
  return { x: (minX + maxX) / 2, y: sy / n, w: maxX - minX };
}
