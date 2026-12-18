"use client";

import { useSyncExternalStore } from "react";
import type {
  AccentDna,
  Assessment,
  Challenge,
  Finding,
  Integrations,
  LipFrame,
  PhraseId,
  QuizAnswers,
  SpeakingType,
  TwinLang,
  TwinVoice,
} from "../types";

// Состояние одной сессии в памяти вкладки. Медиа живут как object URL и не покидают браузер без нужды.

export type Async<T> = { status: "idle" | "pending" | "done" | "error"; data?: T; error?: string };

export interface Recording {
  url: string;
  blob?: Blob;
  mime: string;
  duration: number;
  frames: LipFrame[];
  poster?: string;
  /** Сдвиг звука относительно кадров губ, с (src/lib/avsync.ts). Нет — считаем 0. */
  avOffset?: number;
}

export interface CoachAttempt {
  sound: number;
  lips?: number;
  close: number;
}

/** Сигналы поведения для Speaking Type (docs/LEARNING-TYPE.md §4.1). */
export interface TypeSignals {
  retakes: number;
  /** Средняя громкость записи 0–1 (toWavs). */
  level?: number;
  twinPlays: number;
  langsTried: TwinLang[];
  coachListens: number;
  toneOverride?: "H" | "S";
  /** Четвёртая буква открыта: после коуча или на шеринге. */
  reveal4: boolean;
}

export function initialSignals(): TypeSignals {
  return { retakes: 0, twinPlays: 0, langsTried: [], coachListens: 0, reveal4: false };
}

export interface FlowState {
  mode: "live" | "demo";
  sessionId: string;
  phraseId: PhraseId;
  consent: boolean;
  challenge?: Challenge;
  recording?: Recording;
  wav16?: Blob;
  wav24?: Blob;
  quality?: { quiet: boolean; noFace: boolean };
  assess: Async<Assessment>;
  findings: Finding[];
  dna: Async<AccentDna>;
  /** mock — голос двойника не сгенерирован (нет ключа), играет исходная запись. */
  twin: Async<TwinVoice> & { mock?: boolean };
  video: { status: "idle" | "uploading" | "pending" | "ready" | "failed" | "skipped"; url?: string; startedAt?: number };
  langs: Partial<Record<TwinLang, Async<{ url?: string; text: string; mock?: boolean }>>>;
  wordAudio: Record<string, Async<{ url?: string; mock?: boolean }>>;
  coach: CoachAttempt[];
  integrations?: Integrations;
  demoCoach?: CoachAttempt[];
  /** Пометка демо-набора, если он синтетический. */
  demoNote?: string;
  /** Языки двойника, для которых в демо-наборе есть записанный файл. */
  demoLangs?: string[];
  clip?: { url: string; blob: Blob; mime: string; poster: string };
  /** Ответы опроса Speaking Type — про человека, а не про запись: переживают перезапись. */
  quiz: QuizAnswers;
  quizSkipped: boolean;
  typeSignals: TypeSignals;
  speakingType?: SpeakingType;
}

function newSessionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function initialState(): FlowState {
  return {
    mode: "live",
    sessionId: newSessionId(),
    phraseId: "wv",
    consent: false,
    assess: { status: "idle" },
    findings: [],
    dna: { status: "idle" },
    twin: { status: "idle" },
    video: { status: "idle" },
    langs: {},
    wordAudio: {},
    coach: [],
    quiz: {},
    quizSkipped: false,
    typeSignals: initialSignals(),
  };
}

let state: FlowState = initialState();
const listeners = new Set<() => void>();

export const flow = {
  get: () => state,
  set(patch: Partial<FlowState> | ((s: FlowState) => Partial<FlowState>)) {
    const p = typeof patch === "function" ? patch(state) : patch;
    state = { ...state, ...p };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Новая попытка: сбрасываем результаты, но сохраняем согласие, режим и челлендж. */
  resetResults(keep: Partial<FlowState> = {}) {
    const prev = state;
    if (prev.recording?.url.startsWith("blob:")) URL.revokeObjectURL(prev.recording.url);
    state = {
      ...initialState(),
      mode: prev.mode,
      consent: prev.consent,
      challenge: prev.challenge,
      phraseId: prev.phraseId,
      integrations: prev.integrations,
      quiz: prev.quiz,
      quizSkipped: prev.quizSkipped,
      ...keep,
    };
    listeners.forEach((l) => l());
  },
};

export function useFlow<T>(selector: (s: FlowState) => T): T {
  return useSyncExternalStore(
    flow.subscribe,
    () => selector(state),
    () => selector(serverSnapshot),
  );
}

const serverSnapshot = initialState();
