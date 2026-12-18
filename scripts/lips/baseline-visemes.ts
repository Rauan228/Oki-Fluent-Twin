// Копия src/lib/visemes.ts до калибровки (усреднение, пороги «на глаз») — «до» в таблице стенда.
import type { BlendshapeKey, LipFrame, LipVerdict } from "../../src/lib/types";

/**
 * Пороги визем по blendshapes MediaPipe (ТЗ §9.2).
 * Значения стартовые и не откалиброваны: подбираются на записях 3–5 человек (этап 1).
 */
export const VISEME_CONFIG = {
  w: { roundMin: 0.18, roundGood: 0.45, lipTeethRoll: 0.28 },
  v: { rollMin: 0.12, rollGood: 0.4, roundedPucker: 0.4 },
  th: { jawMin: 0.06, jawMax: 0.4, rollMax: 0.3 },
};

export interface LipScore {
  score: number;
  verdict: LipVerdict;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function avg(frames: LipFrame[], key: BlendshapeKey): number {
  if (!frames.length) return 0;
  return frames.reduce((s, f) => s + (f.bs[key] ?? 0), 0) / frames.length;
}

export function framesIn(frames: LipFrame[], start: number, end: number): LipFrame[] {
  // Звук короткий: расширяем окно, чтобы захватить хотя бы пару кадров.
  const pad = Math.max(0, (0.12 - (end - start)) / 2);
  return frames.filter((f) => f.t >= start - pad && f.t <= end + pad);
}

export function scoreViseme(phoneme: string, frames: LipFrame[]): LipScore | null {
  if (frames.length === 0) return null;
  const pucker = avg(frames, "mouthPucker");
  const funnel = avg(frames, "mouthFunnel");
  const rollLower = avg(frames, "mouthRollLower");
  const jaw = avg(frames, "jawOpen");

  if (phoneme === "w") {
    const c = VISEME_CONFIG.w;
    const round = pucker * 0.6 + funnel * 0.4;
    const score = Math.round(100 * clamp01((round - c.roundMin) / (c.roundGood - c.roundMin)));
    let verdict: LipVerdict = score >= 60 ? "ok" : "unknown";
    if (score < 60 && rollLower >= c.lipTeethRoll) verdict = "lip-teeth";
    return { score, verdict };
  }
  if (phoneme === "v") {
    const c = VISEME_CONFIG.v;
    const score = Math.round(
      100 * clamp01((rollLower - c.rollMin) / (c.rollGood - c.rollMin)) * (1 - clamp01(pucker - 0.2)),
    );
    let verdict: LipVerdict = score >= 60 ? "ok" : "unknown";
    if (score < 60 && pucker >= c.roundedPucker) verdict = "rounded";
    return { score, verdict };
  }
  if (phoneme === "θ" || phoneme === "ð") {
    const c = VISEME_CONFIG.th;
    // Язык камера не видит: оцениваем только приоткрытый рот и расслабленные губы.
    const inRange = jaw >= c.jawMin && jaw <= c.jawMax;
    const score = Math.round(100 * (inRange ? 1 - clamp01((rollLower - c.rollMax) / 0.3) : 0.35));
    const verdict: LipVerdict = jaw < c.jawMin ? "closed" : jaw > c.jawMax ? "too-open" : score >= 60 ? "ok" : "unknown";
    return { score, verdict };
  }
  return null;
}

/** Нормализованная форма «призрака» правильной виземы относительно ширины рта. */
export function ghostShape(phoneme: string): { rx: number; ry: number; label: string } {
  if (phoneme === "w") return { rx: 0.32, ry: 0.32, label: "губы трубочкой" };
  if (phoneme === "v") return { rx: 0.55, ry: 0.14, label: "нижняя губа к зубам" };
  return { rx: 0.48, ry: 0.22, label: "рот чуть приоткрыт" };
}
