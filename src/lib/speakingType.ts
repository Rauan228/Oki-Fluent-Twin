import { dict, type Dict, type Lang } from "./i18n";
import { wordPhonemes, TARGET_PHONEMES } from "./phrases";
import { answerLabel, AXES } from "./speakingTypes";
import type { Assessment, AxisResult, LipFrame, QuizAnswers, SpeakingType, TypeAxis, TypeLetter, TypeStrength, VoiceAnswerSignal } from "./types";
import { framesIn, scoreViseme } from "./visemes";

// Расчёт Speaking Type (docs/LEARNING-TYPE.md §4): запись + ответы + поведение → 4 оси. Чистые функции, без сети.

/** Пороги — предположения, калибровать на живых записях, как VISEME_CONFIG. */
export const TYPE_CONFIG = {
  // Голосовые ответы опроса добавляют вес voice; без них веса нормируются и дают прежние 0.6 / 0.4 и 0.5 / 0.5.
  tempo: { minRate: 2.0, rateSpan: 2.0, pause: 0.3, maxPauses: 3, w: { tempo: 0.35, smooth: 0.25, balance: 0.4 }, mix: { rec: 0.45, voice: 0.25, quiz: 0.3 } },
  mouth: { jaw: [0.08, 0.25], round: [0.15, 0.45], minFrames: 30, maxUnknown: 0.6, w: { jaw: 0.3, round: 0.4, ok: 0.3 }, mix: { rec: 0.75, quiz: 0.25 } },
  start: { latency: [0.4, 1.6], loud: [0.01, 0.06], w: { lat: 0.35, loud: 0.25, fresh: 0.25, full: 0.15 }, mix: { rec: 0.35, voice: 0.3, quiz: 0.35 } },
  /** Голосовые ответы: время до первого слова, слова в минуту, паузы, запинки, громкость. */
  voice: { onset: [0.6, 1.8], wpm: [90, 90], maxPauses: 2, maxHes: 3, loud: [0.02, 0.08], tempo: { wpm: 0.6, smooth: 0.4 }, start: { onset: 0.5, hes: 0.3, loud: 0.2 } },
  tone: { fail: 60, mix: { quiz: 0.6, behavior: 0.4 }, override: 0.9 },
  /** Ответ и замер расходятся — показываем строку «ты думаешь / запись показала». */
  gap: 0.5,
  /** Около 0.5 букву решает ответ. */
  tie: 0.05,
};

export interface TypeInput {
  assessment?: Assessment;
  frames?: LipFrame[];
  avOffset?: number;
  noFace?: boolean;
  level?: number;
  retakes: number;
  quiz: QuizAnswers;
  coach: { close: number }[];
  toneOverride?: "H" | "S";
  twinPlays: number;
  langsTried: number;
  similarity?: number;
  /** Четвёртая буква открыта (после коуча или на шеринге). */
  reveal4: boolean;
  /** Язык строк «Почему так» и значков. Нет — русский. */
  lang?: Lang;
  /** Замеры голосовых ответов опроса; нет — тип как раньше, по одной записи. */
  voice?: VoiceAnswerSignal[];
}

type Ev = Dict["type"]["ev"];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lin = (v: number, [a, span]: number[]) => clamp01((v - a) / span);
const fmt = (v: number, lang: Lang) => v.toFixed(1).replace(".", dict(lang).common.decimal);
const langOf = (i: TypeInput): Lang => i.lang ?? "ru";
const evOf = (i: TypeInput): Ev => dict(langOf(i)).type.ev;
/** Расхождение «ты думаешь / запись показала»: ответ и замер далеко и замер явно по другую сторону от середины. */
function isGap(rec: number | undefined, quiz: number | undefined): boolean {
  return rec !== undefined && quiz !== undefined && Math.abs(rec - quiz) >= TYPE_CONFIG.gap && Math.abs(rec - 0.5) >= 0.1 && rec >= 0.5 !== quiz >= 0.5;
}

const VOWEL = /^[aeiouɪʊəɚɝɛæʌɑɔ]/;

/** Слоги слова: начала групп гласных в фонемах (aʊ, a+ɪ — один слог). */
export function syllables(word: string): number {
  let n = 0;
  let prevVowel = false;
  for (const p of wordPhonemes(word)) {
    const v = VOWEL.test(p);
    if (v && !prevVowel) n++;
    prevVowel = v;
  }
  return Math.max(1, n);
}

function pctl(values: number[], p: number): number {
  const a = [...values].sort((x, y) => x - y);
  return a[Math.round(p * (a.length - 1))] ?? 0;
}

function mix(parts: AxisResult["parts"], w: Partial<Record<keyof AxisResult["parts"], number>>): number | undefined {
  let s = 0;
  let sw = 0;
  for (const k of Object.keys(w) as (keyof AxisResult["parts"])[]) {
    const v = parts[k];
    if (v === undefined) continue;
    s += w[k]! * v;
    sw += w[k]!;
  }
  return sw ? s / sw : undefined;
}

function decide(axis: TypeAxis, parts: AxisResult["parts"], value: number | undefined, fallback: TypeLetter, evidence: string[], gap?: string): AxisResult {
  const [p1, p2] = AXES[axis].poles;
  const v = value ?? 0.5;
  let letter: TypeLetter;
  if (value === undefined) letter = fallback;
  else if (Math.abs(v - 0.5) < TYPE_CONFIG.tie && parts.quiz !== undefined) letter = parts.quiz >= 0.5 ? p1 : p2;
  else letter = v >= 0.5 ? p1 : p2;
  const d = Math.abs(v - 0.5) * 2;
  const strength: TypeStrength = d >= 0.4 ? "clear" : d >= 0.15 ? "lean" : "edge";
  return { axis, letter, value: Math.round(v * 100) / 100, strength, parts, evidence, ...(gap && { gap }) };
}

function quizEvidence(axis: TypeAxis, i: TypeInput): string[] {
  const label = answerLabel(axis, i.quiz[axis], langOf(i));
  return label ? [evOf(i).answer(label)] : [];
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Темп по голосовым ответам: слова в минуту и ровность (без пауз). undefined — замеров нет. */
function voiceTempo(i: TypeInput): { value: number; wpm: number; pauses: number; n: number } | undefined {
  const c = TYPE_CONFIG.voice;
  const vs = (i.voice ?? []).filter((v) => v.wpm !== undefined);
  if (!vs.length) return undefined;
  const value = mean(vs.map((v) => c.tempo.wpm * lin(v.wpm!, c.wpm) + c.tempo.smooth * (1 - Math.min(1, v.pauses / c.maxPauses))));
  return { value, wpm: Math.round(mean(vs.map((v) => v.wpm!))), pauses: vs.reduce((a, v) => a + v.pauses, 0), n: vs.length };
}

/** Старт по голосовым ответам: как быстро заговорил, запинки и паузы, громкость. */
function voiceStart(i: TypeInput): { value: number; onset: number; hes: number; n: number } | undefined {
  const c = TYPE_CONFIG.voice;
  const vs = (i.voice ?? []).filter((v) => v.onset !== undefined);
  if (!vs.length) return undefined;
  const value = mean(
    vs.map((v) => {
      const sub = { onset: 1 - lin(v.onset!, c.onset), hes: 1 - Math.min(1, (v.fillers + v.pauses) / c.maxHes), loud: v.level !== undefined ? lin(v.level, c.loud) : undefined };
      let s = 0;
      let sw = 0;
      for (const k of ["onset", "hes", "loud"] as const) {
        if (sub[k] === undefined) continue;
        s += c.start[k] * sub[k]!;
        sw += c.start[k];
      }
      return s / sw;
    }),
  );
  return { value, onset: mean(vs.map((v) => v.onset!)), hes: vs.reduce((a, v) => a + v.fillers + v.pauses, 0), n: vs.length };
}

function tempoAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.tempo;
  const words = i.assessment?.words ?? [];
  const ev: string[] = [];
  const t = evOf(i);
  let rec: number | undefined;
  if (words.length >= 3 && !i.assessment?.mock) {
    const span = words[words.length - 1].end - words[0].start;
    const syl = words.reduce((s, w) => s + syllables(w.text), 0);
    const rate = span > 0 ? syl / span : 0;
    let hes = 0;
    for (let k = 1; k < words.length; k++) {
      const sentenceEnd = /[.,!?;:]$/.test(words[k - 1].text);
      if (!sentenceEnd && words[k].start - words[k - 1].end >= c.pause) hes++;
    }
    const tempo = lin(rate, [c.minRate, c.rateSpan]);
    const smooth = 1 - Math.min(1, hes / c.maxPauses);
    const o = i.assessment!.overall;
    const balance = clamp01(0.5 + (o.fluency - o.accuracy) / 40);
    rec = c.w.tempo * tempo + c.w.smooth * smooth + c.w.balance * balance;
    ev.push(t.tempo(fmt(rate, langOf(i)), hes));
  } else if (i.assessment?.mock) ev.push(t.tempoMock);
  const vt = voiceTempo(i);
  if (vt) ev.push(t.voiceTempo(vt.wpm, vt.pauses, vt.n));
  const parts = { rec, voice: vt?.value, quiz: i.quiz.tempo };
  let gap: string | undefined;
  if (isGap(rec, parts.quiz))
    gap = parts.quiz! > rec! ? t.tempoGapFast : t.tempoGapSlow;
  return decide("tempo", parts, mix(parts, c.mix), "F", [...ev, ...quizEvidence("tempo", i)], gap);
}

function mouthAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.mouth;
  const words = i.assessment?.words ?? [];
  const frames = i.frames ?? [];
  const off = i.avOffset ?? 0;
  const ev: string[] = [];
  const t = evOf(i);
  let rec: number | undefined;
  if (words.length && frames.length >= c.minFrames && !i.noFace) {
    const s0 = words[0].start - off;
    const s1 = words[words.length - 1].end - off;
    const speech = frames.filter((f) => f.t >= s0 && f.t <= s1);
    const jawVals = speech.map((f) => f.bs.jawOpen ?? 0);
    const jaw = lin(pctl(jawVals, 0.9) - pctl(jawVals, 0.1), c.jaw);
    const rounds: number[] = [];
    let ok = 0;
    let judged = 0;
    let total = 0;
    for (const w of words)
      for (const p of w.phonemes) {
        if (!TARGET_PHONEMES.includes(p.ipa)) continue;
        const win = framesIn(frames, p.start - off, p.end - off);
        if (p.ipa === "w" && win.length) rounds.push(Math.max(...win.map((f) => Math.max(f.bs.mouthPucker ?? 0, f.bs.mouthFunnel ?? 0))));
        const v = scoreViseme(p.ipa, win, frames)?.verdict ?? "unknown";
        total++;
        if (v === "unknown") continue;
        judged++;
        if (v === "ok") ok++;
      }
    const unknownShare = total ? 1 - judged / total : 1;
    if (speech.length >= c.minFrames / 2 && unknownShare <= c.maxUnknown) {
      const round = rounds.length ? lin(rounds.reduce((a, b) => a + b, 0) / rounds.length, c.round) : undefined;
      const okShare = judged ? ok / judged : undefined;
      const sub = { jaw, round, ok: okShare };
      let s = 0;
      let sw = 0;
      for (const k of ["jaw", "round", "ok"] as const) {
        if (sub[k] === undefined) continue;
        s += c.w[k] * sub[k]!;
        sw += c.w[k];
      }
      rec = s / sw;
      const bits = [t.jaw(jaw >= 0.5)];
      if (round !== undefined) bits.push(t.round(round >= 0.5));
      if (judged) bits.push(t.forms(ok, judged));
      ev.push(bits.join(", ").replace(/^./, (ch) => ch.toUpperCase()));
    }
  }
  if (rec === undefined) ev.push(t.noLips);
  const parts = { rec, quiz: i.quiz.mouth };
  let gap: string | undefined;
  if (isGap(rec, parts.quiz))
    gap = parts.quiz! < rec! ? t.mouthGapActor : t.mouthGapMin;
  return decide("mouth", parts, mix(parts, c.mix), "A", [...ev, ...quizEvidence("mouth", i)], gap);
}

function startAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.start;
  const words = i.assessment?.words ?? [];
  const ev: string[] = [];
  let rec: number | undefined;
  if (words.length && !i.assessment?.mock) {
    const lat = 1 - lin(words[0].start, c.latency);
    const loud = i.level !== undefined ? lin(i.level, c.loud) : undefined;
    const fresh = 1 - Math.min(1, i.retakes / 2);
    const full = clamp01(i.assessment!.overall.completeness / 100);
    const sub = { lat, loud, fresh, full };
    let s = 0;
    let sw = 0;
    for (const k of ["lat", "loud", "fresh", "full"] as const) {
      if (sub[k] === undefined) continue;
      s += c.w[k] * sub[k]!;
      sw += c.w[k];
    }
    rec = s / sw;
    ev.push(evOf(i).start(fmt(words[0].start, langOf(i)), i.retakes));
  }
  const vs = voiceStart(i);
  if (vs) ev.push(evOf(i).voiceStart(fmt(vs.onset, langOf(i)), vs.hes, vs.n));
  const parts = { rec, voice: vs?.value, quiz: i.quiz.start };
  return decide("start", parts, mix(parts, c.mix), "B", [...ev, ...quizEvidence("start", i)]);
}

function toneAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.tone;
  const ev: string[] = [];
  const t = evOf(i);
  if (i.toneOverride) {
    const v = i.toneOverride === "H" ? c.override : 1 - c.override;
    return decide("tone", { behavior: v }, v, "S", [t.toneChosen(dict(langOf(i)).type.tone[i.toneOverride])]);
  }
  let behavior: number | undefined;
  const n = i.coach.length;
  if (n) {
    let fails = 0;
    let retries = 0;
    i.coach.forEach((a, k) => {
      if (a.close >= c.fail) return;
      fails++;
      if (k < n - 1) retries++;
    });
    const grind = clamp01((n - 1) / 3);
    behavior = fails ? 0.6 * (retries / fails) + 0.4 * grind : grind;
    ev.push(fails ? t.retries(retries, fails) : t.attempts(n));
  }
  const parts = { quiz: i.quiz.tone, behavior };
  return decide("tone", parts, mix(parts, c.mix), "S", [...quizEvidence("tone", i), ...ev]);
}

function badges(i: TypeInput): SpeakingType["badges"] {
  const out: SpeakingType["badges"] = [];
  const t = dict(langOf(i)).type.badges;
  const first = i.coach[0]?.close;
  const last = i.coach[i.coach.length - 1]?.close;
  if (i.coach.length >= 3 && last - first >= 15) out.push({ id: "grit", text: t.grit(last - first, i.coach.length) });
  if (i.langsTried >= 2) out.push({ id: "polyglot", text: t.polyglot(i.langsTried + 1) });
  if (i.twinPlays >= 3) out.push({ id: "melomane", text: t.melomane(i.twinPlays) });
  if ((i.similarity ?? 0) >= 70) out.push({ id: "voice", text: t.voice(i.similarity!) });
  return out.slice(0, 2);
}

export function computeSpeakingType(i: TypeInput): SpeakingType {
  const axes = [tempoAxis(i), mouthAxis(i), startAxis(i), toneAxis(i)];
  const letters = axes.map((a) => a.letter).join("");
  const recordings = (i.assessment && !i.assessment.mock ? 1 : 0) + (i.voice?.length ?? 0);
  return { code: i.reveal4 ? letters : letters.slice(0, 3), partial: !i.reveal4, axes, badges: badges(i), recordings: Math.max(1, recordings), version: 1 };
}
