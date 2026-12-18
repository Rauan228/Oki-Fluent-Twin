"use client";

import { useSyncExternalStore } from "react";
import { QUESTIONS, SPEAKING_TYPE_ON } from "../speakingTypes";
import type { TypeAxis, VoiceAnswerSignal } from "../types";
import { decodeToMono, encodeWav } from "../wav";
import { currentStream, getAudioContext, pickAudioMime } from "./camera";
import { postForm } from "./pipeline";
import { answerQuiz } from "./speakingType";
import { flow, type QuizVoiceUi } from "./store";
import { track } from "./track";

// Голосовой ответ опроса Speaking Type: микрофон → простой VAD → whisper на сервере → вариант + замеры речи.
// Запись живёт в модуле, а состояние — в flow: смена экрана (обработка → разбор) не обрывает ответ.

/** NEXT_PUBLIC_SPEAKING_TYPE_VOICE=off оставляет опрос только тапом. */
export const SPEAKING_TYPE_VOICE_ON = SPEAKING_TYPE_ON && process.env.NEXT_PUBLIC_SPEAKING_TYPE_VOICE !== "off";

export const VAD = {
  frameMs: 50,
  /** Первые кадры — шум комнаты: порог речи = max(minThr, шум × floorK). */
  calibMs: 250,
  minThr: 0.015,
  floorK: 3,
  /** Сколько ждать начала речи, тишины после речи и всего, мс. */
  waitSpeechMs: 4000,
  tailMs: 900,
  maxMs: 5500,
  /** Речь — не щелчок: подряд звучащих кадров не меньше, мс. */
  minSpeechMs: 200,
};
/** Сколько держать подсвеченный вариант с «Засчитано», мс. */
const COUNTED_MS = 900;

type AnswerResponse = { choice: number | null; heard?: string } & Omit<VoiceAnswerSignal, "level">;

// --- режим «голосом / тапом»: выбор запоминаем в браузере ---

const MODE_KEY = "oki.typeQuizMode";
type QuizMode = "voice" | "tap";
let mode: QuizMode | null = null;
const modeSubs = new Set<() => void>();

function readMode(): QuizMode {
  if (mode) return mode;
  try {
    mode = localStorage.getItem(MODE_KEY) === "tap" ? "tap" : "voice";
  } catch {
    mode = "voice";
  }
  return mode;
}

export function setQuizMode(m: QuizMode) {
  mode = m;
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* хранилище недоступно — выбор живёт до перезагрузки */
  }
  if (m === "tap") cancelVoiceAnswer();
  // Явный выбор «Голосом» возвращает голос и на вопросе, где показывали кнопки.
  else if (flow.get().quizVoiceUi.tapAxis) setUi({ phase: "idle" });
  track("type_quiz_mode", { mode: m });
  modeSubs.forEach((l) => l());
}

export function useQuizMode(): QuizMode {
  return useSyncExternalStore(
    (l) => {
      modeSubs.add(l);
      return () => modeSubs.delete(l);
    },
    readMode,
    () => "voice",
  );
}

/** Голос доступен: флаг, живой режим (в демо — только тап) и запись звука в браузере. */
export function voiceAvailable(): boolean {
  return (
    SPEAKING_TYPE_VOICE_ON &&
    flow.get().mode === "live" &&
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

// --- уровни для живой волны: отдельная подписка, чтобы 20 раз в секунду не трогать flow ---

let levels: number[] = [];
const levelSubs = new Set<(l: number[]) => void>();
export function onLevels(fn: (l: number[]) => void) {
  levelSubs.add(fn);
  fn(levels);
  return () => {
    levelSubs.delete(fn);
  };
}
function pushLevel(v: number) {
  levels = [...levels.slice(-39), v];
  levelSubs.forEach((f) => f(levels));
}

// --- состояние ---

const setUi = (ui: QuizVoiceUi) => flow.set({ quizVoiceUi: ui });
export const isBusy = (p: QuizVoiceUi["phase"]) => p === "starting" || p === "listening" || p === "recognising";
let voiceUsed = false;

/**
 * Человек отвечает голосом: идёт запись, распознавание или «Засчитано» — или он уже отвечал голосом и опрос не закончен.
 * Тогда экран обработки не уводит в разбор сам (между вопросами это так же резко, как посреди ответа).
 */
export function voiceEngaged(): boolean {
  const s = flow.get();
  const p = s.quizVoiceUi.phase;
  const pending = !s.quizSkipped && QUESTIONS.some((q) => s.quiz[q.axis] === undefined);
  return isBusy(p) || p === "matched" || (voiceUsed && pending);
}

let session: { id: number; stop: () => void; abort: () => void } | null = null;
let seq = 0;

/** Кнопки вместо голоса для этого вопроса: «Выбрать тапом» или после неудачи. */
export function showTap(axis: TypeAxis, reason?: QuizVoiceUi["reason"]) {
  cancelVoiceAnswer();
  setUi({ phase: reason ? "failed" : "idle", axis, reason, tapAxis: axis });
}

export function cancelVoiceAnswer() {
  session?.abort();
  session = null;
  if (isBusy(flow.get().quizVoiceUi.phase)) setUi({ phase: "idle" });
}

/** «Готово» — закончить запись раньше, чем сработает пауза. */
export function stopVoiceAnswer() {
  session?.stop();
}

/** Свой поток микрофона: копия звуковой дорожки камеры (без нового запроса), иначе тихий getUserMedia — доступ уже дан. */
async function micStream(): Promise<MediaStream> {
  const live = currentStream()?.getAudioTracks().find((t) => t.readyState === "live");
  if (live) return new MediaStream([live.clone()]);
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
}

export async function startVoiceAnswer(axis: TypeAxis) {
  if (session || isBusy(flow.get().quizVoiceUi.phase)) return;
  const id = ++seq;
  voiceUsed = true;
  let aborted = false;
  const alive = () => !aborted && session?.id === id;
  setUi({ phase: "starting", axis });
  levels = [];

  let stream: MediaStream;
  try {
    stream = await micStream();
  } catch {
    if (seq === id) showTap(axis, "mic");
    return;
  }
  const ctx = getAudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const mime = pickAudioMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  let finish: (spoke: boolean) => void = () => undefined;
  const done = new Promise<boolean>((r) => (finish = r));
  const buf = new Float32Array(analyser.fftSize);
  const t0 = performance.now();
  let floor: number[] = [];
  let thr = VAD.minThr;
  let voicedMs = 0;
  let spoke = false;
  let lastVoice = 0;
  let loudSum = 0;
  let loudN = 0;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const level = Math.sqrt(sum / buf.length);
    pushLevel(level);
    const now = performance.now() - t0;
    if (now < VAD.calibMs) {
      floor.push(level);
      return;
    }
    if (floor.length) {
      floor.sort((a, b) => a - b);
      thr = Math.max(VAD.minThr, floor[Math.floor(floor.length / 2)] * VAD.floorK);
      floor = [];
    }
    if (level > thr) {
      voicedMs += VAD.frameMs;
      lastVoice = now;
      loudSum += level;
      loudN++;
      if (voicedMs >= VAD.minSpeechMs) spoke = true;
    } else if (!spoke) voicedMs = 0;
    if ((!spoke && now > VAD.waitSpeechMs) || (spoke && now - lastVoice > VAD.tailMs) || now > VAD.maxMs) finish(spoke);
  }, VAD.frameMs);

  session = {
    id,
    stop: () => finish(spoke),
    abort: () => {
      aborted = true;
      finish(false);
    },
  };
  rec.start(100);
  setUi({ phase: "listening", axis });
  track("type_voice_started", { q: axis });

  const heardSpeech = await done;
  clearInterval(timer);
  if (rec.state !== "inactive") rec.stop();
  await stopped;
  src.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  if (!alive()) return;
  if (!heardSpeech) {
    session = null;
    track("type_voice_failed", { q: axis, reason: "silence" });
    showTap(axis, "silence");
    return;
  }

  setUi({ phase: "recognising", axis });
  let res: AnswerResponse | null = null;
  let reason: QuizVoiceUi["reason"] = "error";
  try {
    const wav = encodeWav(await decodeToMono(new Blob(chunks, { type: rec.mimeType || mime }), 16000), 16000);
    const form = new FormData();
    form.append("wav", wav, "answer.wav");
    form.append("axis", axis);
    res = await postForm<AnswerResponse>("/api/type/answer", form);
    if (res.choice === null) reason = "unclear";
  } catch (e) {
    reason = e instanceof Error && e.message === "no-speech" ? "silence" : "error";
  }
  if (!alive()) return;
  session = null;
  const q = QUESTIONS.find((x) => x.axis === axis)!;
  if (!res || res.choice === null || res.choice < 0 || res.choice >= q.values.length) {
    track("type_voice_failed", { q: axis, reason });
    showTap(axis, reason);
    if (res?.heard) flow.set((s) => ({ quizVoiceUi: { ...s.quizVoiceUi, heard: res!.heard } }));
    return;
  }

  const choice = res.choice;
  const signal: VoiceAnswerSignal = {
    onset: res.onset,
    wpm: res.wpm,
    pauses: res.pauses ?? 0,
    fillers: res.fillers ?? 0,
    level: loudN ? Math.round((loudSum / loudN) * 1000) / 1000 : undefined,
  };
  setUi({ phase: "matched", axis, choice, heard: res.heard });
  // «Засчитано» видно чуть меньше секунды, потом следующий вопрос — тем же путём, что и тап.
  await new Promise((r) => setTimeout(r, COUNTED_MS));
  flow.set((s) => ({ quizVoice: { ...s.quizVoice, [axis]: signal } }));
  if (flow.get().quiz[axis] === undefined) answerQuiz(axis, q.values[choice], "voice");
  if (flow.get().quizVoiceUi.phase === "matched") setUi({ phase: "idle" });
}
