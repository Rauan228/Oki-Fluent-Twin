"use client";

import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { BLENDSHAPE_KEYS, type BlendshapeKey, type LipFrame } from "../types";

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

let landmarker: Promise<FaceLandmarker> | null = null;

// WASM MediaPipe пишет служебное «INFO: Created TensorFlow Lite XNNPACK delegate» через console.error,
// и Next.js в dev показывает это как ошибку. Глушим только такие строки.
let infoMuted = false;
function muteMediapipeInfo() {
  if (infoMuted) return;
  infoMuted = true;
  const original = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("INFO: ")) return;
    original(...args);
  };
}

export function loadLandmarker(): Promise<FaceLandmarker> {
  if (!landmarker) {
    muteMediapipeInfo();
    landmarker = (async () => {
      const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const create = (delegate: "GPU" | "CPU") =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/mediapipe/face_landmarker.task", delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
      try {
        return await create("GPU");
      } catch {
        return await create("CPU");
      }
    })();
    landmarker.catch(() => (landmarker = null));
  }
  return landmarker;
}

// Внешний и внутренний контур губ (индексы сетки MediaPipe Face Mesh).
export const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
export const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const LIP_IDS = [...LIPS_OUTER, ...LIPS_INNER];

export interface Detection {
  bs: LipFrame["bs"];
  lips: number[];
}

export function detect(lm: FaceLandmarker, video: HTMLVideoElement, ts: number): Detection | null {
  const res = lm.detectForVideo(video, ts);
  const face = res.faceLandmarks?.[0];
  if (!face) return null;
  const lips: number[] = [];
  for (const i of LIP_IDS) lips.push(+face[i].x.toFixed(4), +face[i].y.toFixed(4));
  const bs: LipFrame["bs"] = {};
  for (const c of res.faceBlendshapes?.[0]?.categories ?? []) {
    if ((BLENDSHAPE_KEYS as readonly string[]).includes(c.categoryName)) bs[c.categoryName as BlendshapeKey] = +c.score.toFixed(3);
  }
  return { bs, lips };
}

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
