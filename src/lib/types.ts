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
}

export type LipVerdict = "ok" | "lip-teeth" | "rounded" | "closed" | "too-open" | "unknown";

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
  preview?: string;
  createdAt: number;
}

export interface Integrations {
  assess: "azure" | "openai" | null;
  twin: "wavespeed" | null;
  dna: "claude" | "openai" | null;
  lipsync: boolean;
  kv: boolean;
}
