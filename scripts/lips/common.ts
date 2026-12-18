// Общее для стенда губ: разметка, кадры, окно звука по выбранному способу тайминга.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evenSpans, phonemeSpans } from "../../src/lib/phonemeTiming";
import type { LipFrame } from "../../src/lib/types";

export const DATA = process.env.LIPDATA ?? join(homedir(), "oki-lipdata");
export const HERE = dirname(fileURLToPath(import.meta.url));

export interface Label {
  id: string;
  clip: string;
  speaker: string;
  source: "grid" | "youtube";
  word: string;
  wordStart: number;
  wordEnd: number;
  phonemes: string[];
  index: number;
  expected: string;
  realized: string;
  correct: boolean;
  proxy: boolean;
  ref: [number, number] | null;
  how: string;
}

export function loadLabels(): Label[] {
  return (JSON.parse(readFileSync(join(HERE, "labels.json"), "utf8")) as { segments: Label[] }).segments;
}

const cache = new Map<string, LipFrame[] | null>();
export function loadFrames(clip: string): LipFrame[] | null {
  if (!cache.has(clip)) {
    const p = join(DATA, "frames", `${clip}.json`);
    cache.set(clip, existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as { frames: LipFrame[] }).frames : null);
  }
  return cache.get(clip)!;
}

/** Отложенные спикеры: на них пороги не подбираются, только проверяются. */
export const HELD_OUT = new Set(["grid-s11", "grid-s15", "grid-s16", "rachel", "keenyn", "vidtimit-fram1", "vidtimit-mabw0", "vidtimit-mreb0"]);

export type Timing = "even" | "prior" | "ref";

/** Окно звука, как его получит приложение: граница слова + деление слова на звуки. ref — эталон (CTC по букве). */
export function soundSpan(l: Label, timing: Timing): { start: number; end: number } {
  if (timing === "ref" && l.ref) return { start: l.ref[0], end: l.ref[1] };
  const spans = (timing === "even" ? evenSpans : phonemeSpans)(l.phonemes, l.wordStart, l.wordEnd);
  return spans[l.index];
}

export function auc(pos: number[], neg: number[]): number {
  if (!pos.length || !neg.length) return NaN;
  let s = 0;
  for (const p of pos) for (const n of neg) s += p > n ? 1 : p === n ? 0.5 : 0;
  return s / (pos.length * neg.length);
}

export const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");
