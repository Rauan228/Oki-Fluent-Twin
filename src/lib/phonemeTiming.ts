// Время звуков внутри слова, когда оценщик даёт только границы слова (whisper).
// Слово делится пропорционально типичной длительности звуков, а не поровну: в «wonderful» /w/ короче гласных.

/** Средняя длительность звука в слитной речи General American, мс (округлённые средние по корпусу TIMIT). */
const PRIOR_MS: Record<string, number> = {
  // гласные
  i: 95, ɪ: 60, ɛ: 75, æ: 115, ɑ: 110, ɔ: 110, ʌ: 70, ə: 50, ʊ: 65, u: 95, ɝ: 110, ɚ: 80,
  aɪ: 145, aʊ: 155, eɪ: 120, oʊ: 130, ɔɪ: 155, a: 90,
  // согласные
  p: 75, b: 60, t: 65, d: 55, k: 75, g: 60, f: 95, v: 60, θ: 95, "θ̞": 80, ð: 45, s: 100, z: 75, ʃ: 110, ʒ: 75, h: 60,
  tʃ: 100, dʒ: 85, m: 65, n: 55, ŋ: 70, l: 60, ɹ: 60, w: 60, j: 55,
};
const DEFAULT_MS = 70;
/** Последний звук слова тянется дольше (предпаузальное удлинение). */
const FINAL_STRETCH = 1.3;

export function phonemeSpans(phonemes: string[], start: number, end: number): { start: number; end: number }[] {
  const w = phonemes.map((p, i) => (PRIOR_MS[p] ?? DEFAULT_MS) * (i === phonemes.length - 1 ? FINAL_STRETCH : 1));
  const total = w.reduce((s, x) => s + x, 0) || 1;
  const k = (end - start) / total;
  let t = start;
  return w.map((x) => {
    const span = { start: t, end: t + x * k };
    t = span.end;
    return span;
  });
}

/** Старое деление поровну — для сравнения в стенде scripts/lips. */
export function evenSpans(phonemes: string[], start: number, end: number): { start: number; end: number }[] {
  const step = (end - start) / Math.max(1, phonemes.length);
  return phonemes.map((_, n) => ({ start: start + n * step, end: start + (n + 1) * step }));
}
