import { wordPhonemes, TARGET_PHONEMES } from "./phrases";
import { answerLabel, AXES } from "./speakingTypes";
import type { Assessment, AxisResult, LipFrame, QuizAnswers, SpeakingType, TypeAxis, TypeLetter, TypeStrength } from "./types";
import { framesIn, scoreViseme } from "./visemes";

// Расчёт Speaking Type (docs/LEARNING-TYPE.md §4): запись + ответы + поведение → 4 оси. Чистые функции, без сети.

/** Пороги — предположения, калибровать на живых записях, как VISEME_CONFIG. */
export const TYPE_CONFIG = {
  tempo: { minRate: 2.0, rateSpan: 2.0, pause: 0.3, maxPauses: 3, w: { tempo: 0.35, smooth: 0.25, balance: 0.4 }, mix: { rec: 0.6, quiz: 0.4 } },
  mouth: { jaw: [0.08, 0.25], round: [0.15, 0.45], minFrames: 30, maxUnknown: 0.6, w: { jaw: 0.3, round: 0.4, ok: 0.3 }, mix: { rec: 0.75, quiz: 0.25 } },
  start: { latency: [0.4, 1.6], loud: [0.01, 0.06], w: { lat: 0.35, loud: 0.25, fresh: 0.25, full: 0.15 }, mix: { rec: 0.5, quiz: 0.5 } },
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
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lin = (v: number, [a, span]: number[]) => clamp01((v - a) / span);
const fmt = (v: number) => v.toFixed(1).replace(".", ",");
/** Расхождение «ты думаешь / запись показала»: ответ и замер далеко и замер явно по другую сторону от середины. */
function isGap(rec: number | undefined, quiz: number | undefined): boolean {
  return rec !== undefined && quiz !== undefined && Math.abs(rec - quiz) >= TYPE_CONFIG.gap && Math.abs(rec - 0.5) >= 0.1 && rec >= 0.5 !== quiz >= 0.5;
}

const VOWEL = /^[aeiouɪʊəɚɝɛæʌɑɔ]/;

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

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

function quizEvidence(axis: TypeAxis, quiz: QuizAnswers): string[] {
  const label = answerLabel(axis, quiz[axis]);
  return label ? [`Ответ: «${label}»`] : [];
}

function tempoAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.tempo;
  const words = i.assessment?.words ?? [];
  const ev: string[] = [];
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
    ev.push(`Темп ${fmt(rate)} слога/с, пауз внутри фраз: ${hes}`);
  } else if (i.assessment?.mock) ev.push("Оценщик в режиме мока — темп по ответу");
  const parts = { rec, quiz: i.quiz.tempo };
  let gap: string | undefined;
  if (isGap(rec, parts.quiz))
    gap = parts.quiz! > rec! ? "Ты думаешь, что говоришь не останавливаясь, а запись показала аккуратный темп" : "Ты думаешь, что тормозишь, а запись показала ровный поток";
  return decide("tempo", parts, mix(parts, c.mix), "F", [...ev, ...quizEvidence("tempo", i.quiz)], gap);
}

function mouthAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.mouth;
  const words = i.assessment?.words ?? [];
  const frames = i.frames ?? [];
  const off = i.avOffset ?? 0;
  const ev: string[] = [];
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
      const bits = [`челюсть двигается ${jaw >= 0.5 ? "активно" : "мало"}`];
      if (round !== undefined) bits.push(`на /w/ губы округлялись ${round >= 0.5 ? "хорошо" : "слабо"}`);
      if (judged) bits.push(`верных форм губ ${ok} из ${judged}`);
      ev.push(bits.join(", ").replace(/^./, (ch) => ch.toUpperCase()));
    }
  }
  if (rec === undefined) ev.push("Камера не разглядела губы — взяли ответ");
  const parts = { rec, quiz: i.quiz.mouth };
  let gap: string | undefined;
  if (isGap(rec, parts.quiz))
    gap = parts.quiz! < rec! ? "Ты сказал «покерфейс», а камера видит актёра 🎭" : "Ты думаешь, что весь в мимике, а камера видит экономные губы";
  return decide("mouth", parts, mix(parts, c.mix), "A", [...ev, ...quizEvidence("mouth", i.quiz)], gap);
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
    ev.push(`Начало речи через ${fmt(words[0].start)} с, перезаписей: ${i.retakes}`);
  }
  const parts = { rec, quiz: i.quiz.start };
  return decide("start", parts, mix(parts, c.mix), "B", [...ev, ...quizEvidence("start", i.quiz)]);
}

function toneAxis(i: TypeInput): AxisResult {
  const c = TYPE_CONFIG.tone;
  const ev: string[] = [];
  if (i.toneOverride) {
    const v = i.toneOverride === "H" ? c.override : 1 - c.override;
    return decide("tone", { behavior: v }, v, "S", [`Ты сам выбрал тон «${i.toneOverride === "H" ? "Строже" : "Мягче"}»`]);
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
    ev.push(fails ? `После неудачных попыток повторил ${retries} из ${fails}` : `Попыток в тренировке: ${n}`);
  }
  const parts = { quiz: i.quiz.tone, behavior };
  return decide("tone", parts, mix(parts, c.mix), "S", [...quizEvidence("tone", i.quiz), ...ev]);
}

function badges(i: TypeInput): SpeakingType["badges"] {
  const out: SpeakingType["badges"] = [];
  const first = i.coach[0]?.close;
  const last = i.coach[i.coach.length - 1]?.close;
  if (i.coach.length >= 3 && last - first >= 15) out.push({ id: "grit", text: `Упорство: +${last - first}% за ${i.coach.length} ${plural(i.coach.length, "попытку", "попытки", "попыток")}` });
  if (i.langsTried >= 2) out.push({ id: "polyglot", text: `Полиглот: двойник на ${i.langsTried + 1} языках` });
  if (i.twinPlays >= 3) out.push({ id: "melomane", text: `Меломан: слушал двойника ${i.twinPlays} ${plural(i.twinPlays, "раз", "раза", "раз")}` });
  if ((i.similarity ?? 0) >= 70) out.push({ id: "voice", text: `Двойник похож на тебя на ${i.similarity}% (оценка модели)` });
  return out.slice(0, 2);
}

export function computeSpeakingType(i: TypeInput): SpeakingType {
  const axes = [tempoAxis(i), mouthAxis(i), startAxis(i), toneAxis(i)];
  const letters = axes.map((a) => a.letter).join("");
  return { code: i.reveal4 ? letters : letters.slice(0, 3), partial: !i.reveal4, axes, badges: badges(i), version: 1 };
}
