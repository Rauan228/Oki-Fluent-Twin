import { dict, type Lang } from "./i18n";
import type { TypeAxis, TypeLetter } from "./types";

// Speaking Type (docs/LEARNING-TYPE.md §3): семейства, 16 типов, вопросы, реплики кота. Тексты — в словарях src/lib/i18n,
// здесь только структура и выбор строки. Без React.

/** Выключатель фичи: NEXT_PUBLIC_SPEAKING_TYPE=off убирает тип со всех экранов. */
export const SPEAKING_TYPE_ON = process.env.NEXT_PUBLIC_SPEAKING_TYPE !== "off";

export type FamilyKey = "FA" | "FM" | "PA" | "PM";

export interface Family {
  name: string;
  about: string;
  /** Кот семейства — существующие иллюстрации, новых не рисуем. */
  img: string;
  /** Фон под котом (у прозрачных PNG). */
  bg: string;
  /** Цвет плиток букв: фон и текст. */
  tile: string;
  border: string;
  /** Фон шапки карточки: градиент в цвете семейства. */
  hero: string;
  /** Точка «ты здесь» на шкалах. */
  dot: string;
}

const FAMILY_STYLE: Record<FamilyKey, Omit<Family, "name" | "about">> = {
  FA: { img: "/img/types/family-FA.webp", bg: "bg-[#ffd7ad]", tile: "bg-orange text-white", border: "border-orange", hero: "from-[#ffe2bf] via-[#ffc98f] to-[#ffab5e]", dot: "bg-orange" },
  FM: { img: "/img/types/family-FM.webp", bg: "bg-teal", tile: "bg-teal text-ink", border: "border-teal", hero: "from-[#dcf7f4] via-[#a9ebe5] to-[#73d6cf]", dot: "bg-[#1fa89f]" },
  PA: { img: "/img/types/family-PA.webp", bg: "bg-lilac", tile: "bg-lilac text-lilac-ink", border: "border-lilac", hero: "from-[#f6efff] via-[#e3d2fd] to-[#c8acf8]", dot: "bg-lilac-ink" },
  PM: { img: "/img/types/family-PM.webp", bg: "bg-butter", tile: "bg-butter text-ink", border: "border-butter", hero: "from-[#fff7d6] via-[#fde9a3] to-[#f8d468]", dot: "bg-[#c98a00]" },
};

/** Иллюстрация: полный код — кот-персонаж типа, неполный — кот семейства (public/img/types, spike/out/type-art.mts). */
export function typeArt(code: string): string {
  return code.length === 4 && isTypeCode(code) ? `/img/types/${code}.webp` : familyOf(code).img;
}

export const MYSTERY_ART = "/img/types/mystery.webp";

/**
 * «Совместим с»: типы, которые дополняют этот по темпу и по губам (как в фразах pairLine — один тянет вперёд,
 * другой следит за звуками). Неполный код — партнёры на уровне семейств.
 */
export function partners(code: string): string[] {
  const flip: Record<string, string> = { F: "P", P: "F", A: "M", M: "A" };
  return [0, 1].map((i) => code.slice(0, i) + flip[code[i]] + code.slice(i + 1));
}

export interface TypeInfo {
  name: string;
  about: string;
  strength: string;
  practice: string;
}

/** Все 16 кодов типов. */
export const TYPE_CODES = Object.keys(dict("ru").type.types);

export function typeInfo(code: string, lang: Lang): TypeInfo | undefined {
  return (dict(lang).type.types as Record<string, TypeInfo>)[code];
}

export const AXIS_ORDER: TypeAxis[] = ["tempo", "mouth", "start", "tone"];

export const AXES: Record<TypeAxis, { poles: [TypeLetter, TypeLetter] }> = {
  tempo: { poles: ["F", "P"] },
  mouth: { poles: ["A", "M"] },
  start: { poles: ["B", "C"] },
  tone: { poles: ["H", "S"] },
};

export interface Question {
  axis: TypeAxis;
  /** value — 0–1 к первому полюсу оси; подписи вариантов — в словаре по тому же индексу. */
  values: number[];
}

/** 4 вопроса по одному тапу. */
export const QUESTIONS: Question[] = [
  { axis: "tempo", values: [1, 0.7, 0] },
  { axis: "mouth", values: [1, 0.5, 0] },
  { axis: "start", values: [1, 0.4, 0] },
  { axis: "tone", values: [1, 0] },
];

export function answerLabel(axis: TypeAxis, value: number | undefined, lang: Lang): string | undefined {
  if (value === undefined) return undefined;
  const i = QUESTIONS.find((q) => q.axis === axis)?.values.indexOf(value) ?? -1;
  return i >= 0 ? dict(lang).type.questions[axis].options[i] : undefined;
}

export function isTypeCode(v: unknown): v is string {
  return typeof v === "string" && /^[FP][AM][BC][HS]?$/.test(v);
}

export function familyOf(code: string, lang: Lang = "ru"): Family {
  const key: FamilyKey = code.slice(0, 2) in FAMILY_STYLE ? (code.slice(0, 2) as FamilyKey) : "FA";
  return { ...FAMILY_STYLE[key], ...dict(lang).type.families[key] };
}

/** Имя для показа: полный код — имя типа, неполный — имя семейства. По умолчанию — русский (скрипты вне интерфейса). */
export function typeTitle(code: string, lang: Lang = "ru"): string {
  return code.length === 4 ? (typeInfo(code, lang)?.name ?? familyOf(code, lang).name) : familyOf(code, lang).name;
}

/** Код для показа: «FMB?» до раскрытия четвёртой буквы. */
export function codeLabel(code: string): string {
  return code.length === 4 ? code : `${code}?`;
}

// --- реплики кота в коуче ---

export type CoachState = "before" | "fail" | "mid" | "good";

export function coachLine(tone: "H" | "S", state: CoachState, c: { word: string; sound: string; close: number; delta: number }, lang: Lang): string {
  const t = dict(lang).type.coach;
  if (tone === "H") {
    if (state === "before") return t.H.before(c.word, c.sound);
    if (state === "fail") return t.H.fail(c.sound);
    if (state === "mid") return t.H.mid(c.close);
    return t.H.good(c.close);
  }
  if (state === "before") return t.S.before(c.word);
  if (state === "fail") return t.S.fail(c.close);
  if (state === "mid") return c.delta > 0 ? t.S.grow(c.delta) : t.S.mid(c.close);
  return t.S.good(c.close);
}

export function coachTip(letters: { tempo?: TypeLetter; mouth?: TypeLetter; start?: TypeLetter }, state: CoachState, lang: Lang): string {
  const t = dict(lang).type.tips;
  if (state === "before") return letters.start === "C" ? t.listenFirst : t.recordFirst;
  if (state === "good") return letters.tempo === "F" ? t.goodFast : t.goodSlow;
  if (letters.mouth === "M") return t.mouthM;
  if (letters.tempo === "P") return t.tempoP;
  if (letters.tempo === "F") return t.tempoF;
  return t.other;
}

// --- сравнение двух типов в челлендже ---

export function pairLine(a: string, b: string, lang: Lang): { same: number; total: number; line: string } {
  const t = dict(lang).type.pairs;
  const n = Math.min(a.length, b.length);
  let same = 0;
  let firstDiff: TypeAxis | undefined;
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) same++;
    else firstDiff ??= AXIS_ORDER[i];
  }
  return { same, total: n, line: firstDiff ? t[firstDiff] : t.same };
}
