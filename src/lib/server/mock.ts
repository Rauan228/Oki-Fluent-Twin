import "server-only";
import { dict } from "../i18n";
import { PHRASES, wordPhonemes } from "../phrases";
import type { AccentDna, Assessment, PhraseId, WordResult } from "../types";
import type { AccentInput } from "./accent";

// Заглушки на время, пока нет ключей. Все ответы помечены mock: true, интерфейс это показывает.

// Типичный паттерн русско/казахоязычного: w→v, θ→s, ð→z.
const HEARD: Record<string, string> = { w: "v", θ: "s", ð: "z" };

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function mockAssessment(phraseId: PhraseId, duration: number, seed = "", reference?: string): Assessment {
  const tokens = (reference ?? PHRASES[phraseId].text).split(/\s+/);
  const lead = Math.min(1, duration * 0.08);
  const span = Math.max(2, duration - lead - 0.4);
  const per = span / tokens.length;
  const words: WordResult[] = tokens.map((text, i) => {
    const key = text.toLowerCase().replace(/[^a-z]/g, "");
    const ph = wordPhonemes(text);
    const start = lead + i * per;
    const end = start + per * 0.85;
    const step = (end - start) / ph.length;
    const phonemes = ph.map((ipa, j) => {
      const bad = ipa in HEARD && hash(seed + key + j) < 0.75;
      const score = bad ? 25 + Math.round(hash(key + seed) * 25) : 78 + Math.round(hash(seed + ipa + i) * 20);
      return { ipa, score, start: start + j * step, end: start + (j + 1) * step, heard: bad ? HEARD[ipa] : undefined };
    });
    const score = Math.round(phonemes.reduce((s, p) => s + p.score, 0) / phonemes.length);
    return { text, score, start, end, phonemes };
  });
  const accuracy = Math.round(words.reduce((s, w) => s + w.score, 0) / words.length);
  return { words, overall: { pron: accuracy - 3, accuracy, fluency: 82, completeness: 100 }, mock: true };
}

export function mockAccentDna(input: AccentInput): AccentDna {
  const enemy = input.errors[0]?.expected ?? "w";
  const t = dict(input.lang).dna;
  return {
    regions: [
      { name: t.kazakhstan, pct: 60 },
      { name: t.russia, pct: 40 },
    ],
    enemy: `/${enemy}/`,
    joke: enemy === "w" ? t.jokeW : enemy === "θ" || enemy === "ð" ? t.jokeTh : t.jokeOk,
    mock: true,
    lang: input.lang,
  };
}
