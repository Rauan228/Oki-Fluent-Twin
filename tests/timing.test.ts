import { describe, expect, it } from "vitest";
import { phonemeSpans } from "@/lib/phonemeTiming";
import { alignWords } from "@/lib/server/openai";

describe("phonemeSpans", () => {
  it("покрывает слово без дыр и даёт /w/ меньше гласной", () => {
    const spans = phonemeSpans(["w", "ʌ", "n", "d", "ɚ", "f", "ə", "l"], 1, 1.6);
    expect(spans[0].start).toBe(1);
    expect(spans.at(-1)!.end).toBeCloseTo(1.6);
    spans.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(spans[i].end));
    expect(spans[0].end - spans[0].start).toBeLessThan(spans[1].end - spans[1].start + 0.02);
  });
});

describe("alignWords", () => {
  it("растягивает слово, которое whisper сжал почти в ноль", () => {
    const heard = [
      { word: "We", start: 0.5, end: 0.52 },
      { word: "were", start: 0.52, end: 0.8 },
    ];
    const [we] = alignWords("We were", heard, 1);
    expect(we.end - we.start).toBeGreaterThan(0.08);
  });

  it("заполняет пропущенное слово между соседями", () => {
    const heard = [
      { word: "Wow", start: 0.1, end: 0.4 },
      { word: "a", start: 0.7, end: 0.8 },
    ];
    const words = alignWords("Wow what a", heard, 1);
    expect(words[1].start).toBeCloseTo(0.4);
    expect(words[1].end).toBeCloseTo(0.7);
  });
});
