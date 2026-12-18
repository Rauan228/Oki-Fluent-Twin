import { dict, type Lang } from "./i18n";
import { TARGET_PHONEMES } from "./phrases";
import type { Assessment, Finding, LipFrame, LipVerdict } from "./types";
import { framesIn, scoreViseme } from "./visemes";

/** Порог ошибки по звуку (ТЗ §9.1), калибруется. */
export const ERROR_THRESHOLD = 60;

const SOUND_NAMES: Record<string, string> = { w: "/w/", v: "/v/", θ: "/θ/", ð: "/ð/" };

export function phonemeLabel(ipa: string): string {
  return SOUND_NAMES[ipa] ?? `/${ipa}/`;
}

/** Подсказка по звуку и вердикту губ на языке интерфейса. Экран зовёт её при показе: смена языка не пересчитывает разбор. */
export function hintFor(phoneme: string, verdict: LipVerdict, heard: string | undefined, lang: Lang): string {
  const t = dict(lang).hints;
  const heardPart = heard && heard !== phoneme ? t.heard(heard) : "";
  switch (phoneme) {
    case "w":
      // Модель видит «не округлил, нижняя губа поджата», а касание зубов прямо не меряет — формулируем так.
      if (verdict === "lip-teeth") return t.wLipTeeth;
      return heardPart + t.w;
    case "v":
      if (verdict === "rounded") return t.vRounded;
      if (verdict === "no-contact") return heardPart + t.vNoContact;
      return heardPart + t.v;
    case "θ":
    case "ð": {
      const voiced = phoneme === "ð";
      if (verdict === "no-tongue") return heardPart + t.thNoTongue(voiced);
      if (verdict === "lip-teeth") return heardPart + t.thLipTeeth(phonemeLabel(phoneme));
      if (verdict === "closed") return heardPart + t.thClosed;
      return heardPart + t.th(phonemeLabel(phoneme), voiced);
    }
    default:
      return heardPart + t.other;
  }
}

/**
 * 1–3 главные ошибки по целевым звукам; если ошибок нет — самый слабый звук.
 * avOffset — сдвиг звука относительно кадров губ (src/lib/avsync.ts): кадры звука [s, e] — это [s − avOffset, e − avOffset].
 */
export function buildFindings(assessment: Assessment, frames: LipFrame[], avOffset = 0, lang: Lang = "ru"): Finding[] {
  const candidates: Finding[] = [];
  assessment.words.forEach((w, wordIndex) => {
    for (const p of w.phonemes) {
      if (!TARGET_PHONEMES.includes(p.ipa)) continue;
      const lip = scoreViseme(p.ipa, framesIn(frames, p.start - avOffset, p.end - avOffset), frames);
      const verdict: LipVerdict = lip?.verdict ?? "unknown";
      candidates.push({
        phoneme: p.ipa,
        word: w.text,
        wordIndex,
        start: p.start,
        end: p.end,
        soundScore: Math.round(p.score),
        heard: p.heard,
        lipScore: lip?.score,
        lipVerdict: verdict,
        hint: hintFor(p.ipa, verdict, p.heard, lang),
      });
    }
  });
  candidates.sort((a, b) => a.soundScore - b.soundScore);
  const errors = candidates.filter((c) => c.soundScore < ERROR_THRESHOLD);
  // Одна карточка на звук: три одинаковые /w/ подряд ничего не добавляют.
  const seen = new Set<string>();
  const unique = (errors.length ? errors : candidates.slice(0, 1)).filter((c) => {
    if (seen.has(c.phoneme)) return false;
    seen.add(c.phoneme);
    return true;
  });
  return unique.slice(0, 3);
}

/** «Близость к двойнику» (ТЗ §9.3). Без данных губ считаем только по звуку. */
export function closeness(sound: number, lips?: number): number {
  if (lips === undefined) return Math.round(sound);
  return Math.round(0.7 * sound + 0.3 * lips);
}

export type WordTone = "good" | "mid" | "bad";
export function wordTone(score: number): WordTone {
  if (score >= 80) return "good";
  if (score >= ERROR_THRESHOLD) return "mid";
  return "bad";
}

/** Границы первого предложения — для короткого ролика «до/после». */
export function firstSentenceRange(words: { text: string; start: number; end: number }[]): [number, number] | null {
  if (!words.length) return null;
  const start = words[0].start;
  let end = words[words.length - 1].end;
  const dot = words.findIndex((w, i) => i < words.length - 1 && /[.!?]$/.test(w.text));
  if (dot >= 0) end = words[dot].end;
  return [Math.max(0, start - 0.25), end + 0.35];
}
