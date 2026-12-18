"use client";

import { computeSpeakingType } from "../speakingType";
import { SPEAKING_TYPE_ON } from "../speakingTypes";
import type { TwinLang, TypeAxis } from "../types";
import { getLang } from "./lang";
import { flow, type TypeSignals } from "./store";
import { track } from "./track";

// Speaking Type в сессии: пересчёт после разбора, ответов и действий в коуче. Всё в браузере.

export function recomputeType() {
  if (!SPEAKING_TYPE_ON) return;
  const s = flow.get();
  if (!s.assess.data) return;
  const sig = s.typeSignals;
  const speakingType = computeSpeakingType({
    assessment: s.assess.data,
    frames: s.recording?.frames,
    avOffset: s.recording?.avOffset,
    noFace: s.quality?.noFace,
    level: sig.level,
    retakes: sig.retakes,
    quiz: s.quiz,
    coach: s.coach,
    toneOverride: sig.toneOverride,
    twinPlays: sig.twinPlays,
    langsTried: sig.langsTried.length,
    similarity: s.twin.data?.similarity,
    reveal4: sig.reveal4,
    lang: getLang(),
    voice: Object.values(s.quizVoice),
  });
  const prev = s.speakingType;
  flow.set({ speakingType });
  if (!prev || prev.code !== speakingType.code) track("type_revealed", { code: speakingType.code, partial: speakingType.partial, mode: s.mode });
}

function patchSignals(p: Partial<TypeSignals>) {
  flow.set((s) => ({ typeSignals: { ...s.typeSignals, ...p } }));
  recomputeType();
}

export function answerQuiz(axis: TypeAxis, value: number, via: "tap" | "voice" = "tap") {
  flow.set((s) => ({ quiz: { ...s.quiz, [axis]: value } }));
  track("type_quiz_answered", { q: axis, value, via });
  recomputeType();
}

export function skipQuiz() {
  flow.set({ quizSkipped: true });
  track("type_quiz_skipped", { answered: Object.keys(flow.get().quiz).length });
  recomputeType();
}

export function noteTwinPlay() {
  patchSignals({ twinPlays: flow.get().typeSignals.twinPlays + 1 });
}

export function noteLang(lang: TwinLang) {
  const langs = flow.get().typeSignals.langsTried;
  if (lang !== "en" && !langs.includes(lang)) patchSignals({ langsTried: [...langs, lang] });
}

export function noteCoachListen() {
  patchSignals({ coachListens: flow.get().typeSignals.coachListens + 1 });
}

export function setToneOverride(tone: "H" | "S") {
  track("coach_tone_toggled", { to: tone });
  patchSignals({ toneOverride: tone });
}

/** Четвёртая буква: открываем на шеринге — после коуча или вместо него. */
export function revealFourth() {
  const s = flow.get();
  if (!SPEAKING_TYPE_ON || s.typeSignals.reveal4) return;
  track("type_letter4_revealed", { viaCoach: s.coach.length > 0 });
  patchSignals({ reveal4: true });
}

/** Тон кота сейчас: явный выбор → ответ/поведение → мягкий по умолчанию. */
export function currentTone(): "H" | "S" {
  const s = flow.get();
  return s.typeSignals.toneOverride ?? (s.speakingType?.axes[3]?.letter === "H" ? "H" : "S");
}
