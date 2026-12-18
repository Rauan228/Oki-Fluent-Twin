"use client";

import { buildFindings } from "../analysis";
import type { AccentDna, Assessment, LipFrame, PhraseId, WordResult } from "../types";
import { getLang } from "./lang";
import { DEMO_BASE } from "./pipeline";
import { recomputeType } from "./speakingType";
import { flow, type CoachAttempt } from "./store";

// «Посмотреть на примере» (ТЗ §4.3): тот же маршрут на сохранённой записи и сохранённых ответах API.

export interface DemoManifest {
  phraseId: PhraseId;
  video: string;
  mime: string;
  duration: number;
  frames: LipFrame[];
  assessment: Assessment;
  accentDna?: AccentDna;
  twin: { audio: string; words?: WordResult[]; score?: number; similarity?: number };
  twinVideo?: string;
  coach?: CoachAttempt[];
  langs?: string[];
  poster?: string;
  capturedAt?: string;
  /** Пометка, если набор синтетический (озвучка синтезатором, а не живой человек). Показываем перевод из словаря, это поле — запасной вариант. */
  synthetic?: string;
}

const DEFAULT_COACH: CoachAttempt[] = [
  { sound: 58, lips: 52, close: 56 },
  { sound: 74, lips: 66, close: 72 },
  { sound: 84, lips: 76, close: 82 },
];

export async function startDemo(): Promise<void> {
  const res = await fetch(`${DEMO_BASE}manifest.json`, { cache: "no-store" });
  if (!res.ok) throw new Error("demo manifest missing");
  const m = (await res.json()) as DemoManifest;
  flow.resetResults({ mode: "demo", consent: false, challenge: flow.get().challenge, phraseId: m.phraseId });
  const findings = buildFindings(m.assessment, m.frames, 0, getLang());
  flow.set({
    recording: { url: DEMO_BASE + m.video, mime: m.mime, duration: m.duration, frames: m.frames, poster: m.poster ? DEMO_BASE + m.poster : undefined },
    assess: { status: "done", data: m.assessment },
    findings,
    dna: m.accentDna ? { status: "done", data: m.accentDna } : { status: "idle" },
    twin: { status: "done", data: { audioUrl: DEMO_BASE + m.twin.audio, words: m.twin.words, score: m.twin.score, similarity: m.twin.similarity } },
    video: m.twinVideo ? { status: "ready", url: DEMO_BASE + m.twinVideo } : { status: "failed" },
    demoCoach: m.coach ?? DEFAULT_COACH,
    demoNote: m.synthetic,
    demoLangs: m.langs ?? [],
  });
  recomputeType();
}
