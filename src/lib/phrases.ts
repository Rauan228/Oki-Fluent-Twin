import type { PhraseId, TwinLang } from "./types";

export interface Phrase {
  id: PhraseId;
  text: string;
  /** Целевые фонемы IPA, которые разбираем в первую очередь. */
  targets: string[];
  /** Готовые переводы для мультиязычного двойника: фразы фиксированы, LLM не нужен. */
  translations: Record<Exclude<TwinLang, "en">, string>;
}

export const PHRASES: Record<PhraseId, Phrase> = {
  wv: {
    id: "wv",
    text: "Wow, what a wonderful view. We were very well.",
    targets: ["w", "v"],
    translations: {
      es: "¡Guau, qué vista tan maravillosa! Estábamos muy bien.",
      tr: "Vay, ne harika bir manzara. Çok iyiydik.",
      ru: "Ого, какой чудесный вид. У нас всё было отлично.",
    },
  },
  th: {
    id: "th",
    text: "I think this Thursday is the third.",
    targets: ["θ", "ð"],
    translations: {
      es: "Creo que este jueves es el tercero.",
      tr: "Bence bu perşembe ayın üçü.",
      ru: "Я думаю, этот четверг — третье число.",
    },
  },
};

export const TARGET_PHONEMES = ["w", "v", "θ", "ð"];

/** Фонемы слов из фраз (General American, IPA) — для таймингов звуков и целевых фонем. */
const WORD_PHONEMES: Record<string, string[]> = {
  wow: ["w", "aʊ"],
  what: ["w", "ʌ", "t"],
  a: ["ə"],
  wonderful: ["w", "ʌ", "n", "d", "ɚ", "f", "ə", "l"],
  view: ["v", "j", "u"],
  we: ["w", "i"],
  were: ["w", "ɝ"],
  very: ["v", "ɛ", "ɹ", "i"],
  well: ["w", "ɛ", "l"],
  i: ["a", "ɪ"],
  think: ["θ", "ɪ", "ŋ", "k"],
  this: ["ð", "ɪ", "s"],
  thursday: ["θ", "ɝ", "z", "d", "eɪ"],
  is: ["ɪ", "z"],
  the: ["ð", "ə"],
  third: ["θ", "ɝ", "d"],
  // Слова с целевыми звуками из абзаца Speech Accent Archive («Please call Stella…») — для проверки оценщика.
  these: ["ð", "i", "z"],
  things: ["θ", "ɪ", "ŋ", "z"],
  // /θ/ и /ð/ в конце «with» — оба нормальные варианты, поэтому конец слова не проверяем.
  with: ["w", "ɪ", "θ̞"],
  five: ["f", "aɪ", "v"],
  of: ["ʌ", "v"],
  thick: ["θ", "ɪ", "k"],
  brother: ["b", "ɹ", "ʌ", "ð", "ɚ"],
  will: ["w", "ɪ", "l"],
  wednesday: ["w", "ɛ", "n", "z", "d", "eɪ"],
  three: ["θ", "ɹ", "i"],
};

export function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z']/g, "");
}

export function wordPhonemes(word: string): string[] {
  const key = normWord(word).replace(/'/g, "");
  // Незнакомое слово: буквы как грубая разметка, но без целевых звуков — «snow» не должно дать ложный /w/.
  if (WORD_PHONEMES[key]) return WORD_PHONEMES[key];
  const letters = key.split("").filter((c) => !TARGET_PHONEMES.includes(c)).slice(0, 4);
  return letters.length ? letters : ["?"];
}

export function randomPhraseId(): PhraseId {
  return Math.random() < 0.5 ? "wv" : "th";
}

export function isPhraseId(v: unknown): v is PhraseId {
  return v === "wv" || v === "th";
}

/** Слово для подсветки в карточке фразы — первое, где есть целевой звук. */
export function highlightWord(id: PhraseId): string {
  return id === "wv" ? "Wow" : "think";
}
