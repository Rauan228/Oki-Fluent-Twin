import type { Lang } from "./i18n";

// Общие типы клиента и сервера. Время везде в секундах от начала записи.

export type PhraseId = "wv" | "th";
export type TwinLang = "en" | "es" | "tr" | "ru";

export interface PhonemeResult {
  ipa: string;
  score: number;
  start: number;
  end: number;
  /** Что услышал оценщик вместо эталона (Azure NBestPhonemes или ответ модели). */
  heard?: string;
}

export interface WordResult {
  text: string;
  score: number;
  start: number;
  end: number;
  errorType?: string;
  phonemes: PhonemeResult[];
}

export interface Assessment {
  words: WordResult[];
  overall: { pron: number; accuracy: number; fluency: number; completeness: number };
  /** true — ответ сгенерирован заглушкой, потому что ключа оценщика нет. */
  mock?: boolean;
}

export interface AccentDna {
  regions: { name: string; pct: number }[];
  enemy: string;
  joke: string;
  mock?: boolean;
  /** Язык, на котором написана карточка. Нет поля — русский (старые ответы и пример). */
  lang?: Lang;
}

export const BLENDSHAPE_KEYS = [
  "jawOpen",
  "mouthPucker",
  "mouthFunnel",
  "mouthRollLower",
  "mouthRollUpper",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthClose",
] as const;
export type BlendshapeKey = (typeof BLENDSHAPE_KEYS)[number];

export interface LipFrame {
  t: number;
  bs: Partial<Record<BlendshapeKey, number>>;
  /** Точки внешнего и внутреннего контура губ, нормализованные [x0,y0,x1,y1,...]. */
  lips?: number[];
  /** Пиксели внутри рта (src/lib/lipFeatures.ts). Нет поля — оценка только по blendshapes и контуру. */
  mouth?: MouthPixels;
}

/**
 * Что видно в просвете рта — внутри внутреннего контура губ. Доли 0–1 от площади просвета.
 * Цвет классов относительный: «тёмное» темнее губ, «зубы» светлее губ и не красные, «язык» красный, как губы.
 */
export interface MouthPixels {
  /** Площадь просвета в пикселях вырезки шириной 64 (0 — рот закрыт). */
  n: number;
  tongue: number;
  teeth: number;
  dark: number;
  /** Доля зубов в верхней половине просвета — верхние зубы над нижней губой (/v/). */
  teethTop: number;
  /** Доля языка в центре просвета (средние 60 % ширины, без каймы у края) — кончик языка между зубами (/θ ð/). */
  tongueMid: number;
  /** Доля центральных столбцов просвета, где сверху вниз: зубы → сразу язык, без тёмной полости между ними (/θ ð/). */
  tongueTip: number;
  /** Ширина рта в пикселях исходного кадра — хватает ли разрешения. */
  px: number;
  /** Яркость губ 0–1 — хватает ли света. */
  lum: number;
  /** Насколько губы краснее кожи (×10) — можно ли верить относительному цвету. */
  contrast: number;
  /** Яркость кожи 0–1. */
  skin: number;
}

/**
 * ok — визема верная; lip-teeth — губа у зубов (на /w/ вышло /v/, на /θ/ — /f/); rounded — губы округлены (на /v/ вышло /w/);
 * no-contact — на /v/ губа не дошла до зубов; no-tongue — на /θ ð/ язык не виден между зубами; closed — рот закрыт;
 * unknown — не разглядели (мало кадров, мелко, темно).
 */
export type LipVerdict = "ok" | "lip-teeth" | "rounded" | "no-contact" | "no-tongue" | "closed" | "too-open" | "unknown";

export interface Finding {
  phoneme: string;
  word: string;
  wordIndex: number;
  start: number;
  end: number;
  soundScore: number;
  heard?: string;
  lipScore?: number;
  lipVerdict: LipVerdict;
  /** Подсказка на языке момента разбора; экран показывает hintFor() на текущем языке. */
  hint: string;
}

export interface TwinVoice {
  audioUrl: string;
  /** Тайминги слов в аудио двойника. */
  words?: WordResult[];
  /** Оценка произношения двойника — объективная проверка «без акцента». */
  score?: number;
  /** Насколько голос двойника похож на исходный, 0–100 (оценка модели). */
  similarity?: number;
  /** Публичный URL аудио у провайдера — нужен липсинку. */
  sourceUrl?: string;
  /** Подписанный токен образца голоса: по нему сервер делает языки и слово для тренировки. */
  ref?: string;
  mock?: boolean;
}

export interface Challenge {
  id: string;
  name: string;
  score: number;
  phraseId: PhraseId;
  hardPhoneme: string;
  accentDna?: AccentDna;
  /** Код Speaking Type автора: «FMB» или «FMBH». Нет — ссылка старая или тип выключен. */
  speakingType?: string;
  /** Создан из «Посмотреть на примере»: балл — кота Oki, а не автора. */
  demo?: boolean;
  createdAt: number;
}

/** Результат друга, принявшего вызов. Хранится вместе с вызовом (30 дней); кроме имени — ничего личного. */
export interface ChallengeResult {
  id: string;
  /** Пусто — друг не назвался, интерфейс подпишет «Друг». */
  name: string;
  score: number;
  hardPhoneme: string;
  speakingType?: string;
  /** Пройдено на примере (только для вызовов из примера). */
  demo?: boolean;
  createdAt: number;
}

// --- Speaking Type (docs/LEARNING-TYPE.md) ---

export type TypeAxis = "tempo" | "mouth" | "start" | "tone";
export type TypeLetter = "F" | "P" | "A" | "M" | "B" | "C" | "H" | "S";
export type TypeStrength = "clear" | "lean" | "edge";
export type TypeBadge = "melomane" | "polyglot" | "grit" | "voice";

export interface AxisResult {
  axis: TypeAxis;
  letter: TypeLetter;
  /** 0–1, 1 — первый полюс (F, A, B, H). */
  value: number;
  strength: TypeStrength;
  /** Вклад источников до смешивания; нет поля — источника не было. */
  parts: { rec?: number; quiz?: number; behavior?: number; voice?: number };
  /** Улики для «Почему так», уже на языке интерфейса (пересчитываются при смене языка). */
  evidence: string[];
  /** Самоощущение и замер расходятся на ≥ 0.5 — строка «ты думаешь / запись показала». */
  gap?: string;
}

export interface SpeakingType {
  /** «FMB» до раскрытия четвёртой буквы, «FMBH» после. */
  code: string;
  partial: boolean;
  axes: AxisResult[];
  /** Значки (не оси), не больше двух, текст уже готов на языке интерфейса. */
  badges: { id: TypeBadge; text: string }[];
  /** Сколько записей легло в тип: основная + голосовые ответы опроса. Нет поля — одна. */
  recordings?: number;
  version: 1;
}

/** Замеры одного голосового ответа опроса (src/lib/voiceAnswer.ts): время до первого слова, темп, паузы, запинки. */
export interface VoiceAnswerSignal {
  /** С от начала записи ответа до первого слова. */
  onset?: number;
  /** Слов в минуту; нет — слов слишком мало. */
  wpm?: number;
  /** Паузы ≥ 0.35 с между словами. */
  pauses: number;
  /** «um», «uh», «er»… */
  fillers: number;
  /** Громкость голоса в ответе (RMS звучащих кадров, 0–1). */
  level?: number;
}

/** Ответы опроса: 0–1 по оси, нет поля — вопрос пропущен или ещё не задан. */
export type QuizAnswers = Partial<Record<TypeAxis, number>>;

export interface Integrations {
  assess: "azure" | "openai" | null;
  twin: "wavespeed" | null;
  dna: "claude" | "openai" | null;
  lipsync: boolean;
  kv: boolean;
}
