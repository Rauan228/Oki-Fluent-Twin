import type { LipFrame } from "./types";
import { lipGeometry, lipNorm } from "./visemes";

// Сдвиг между таймлайном губ и звуком записи: время кадров считается от onstart MediaRecorder,
// а звук — от первого сэмпла в файле; камера и микрофон к тому же запаздывают по-разному.
// Ищем сдвиг взаимной корреляцией огибающей звука и раскрытия рта.

const HOP = 0.01;
/** Пик раскрытия рта отстаёт от пика громкости: сдвиг на синхронных записях (медиана, стенд scripts/lips), с. */
export const NATURAL_LAG = -0.018;
const MAX_LAG = 0.3;
/** Ниже этой корреляции сдвиг не применяем — речи или кадров мало. */
const MIN_CORR = 0.25;

/** Огибающая: логарифм энергии в окнах 20 мс с шагом 10 мс. */
export function audioEnvelope(samples: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.round(sampleRate * HOP);
  const win = hop * 2;
  const n = Math.max(0, Math.floor((samples.length - win) / hop) + 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * hop; k < i * hop + win; k++) s += samples[k] * samples[k];
    out[i] = Math.log10(s / win + 1e-8);
  }
  return out;
}

/** Раскрытие рта по кадрам на сетке 10 мс (линейная интерполяция). */
function openness(frames: LipFrame[], n: number): Float32Array | null {
  const norm = lipNorm(frames);
  const pts = frames
    .filter((f) => f.lips?.length === 80)
    .map((f) => ({ t: f.t, v: norm ? lipGeometry(f.lips!).gap / norm.upper : (f.bs.jawOpen ?? 0) }));
  if (pts.length < 10) return null;
  const out = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i * HOP;
    while (j < pts.length - 2 && pts[j + 1].t < t) j++;
    const a = pts[j],
      b = pts[j + 1];
    out[i] = t <= a.t ? a.v : t >= b.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
  }
  return out;
}

function boxMean(x: Float32Array, r: number): Float32Array {
  const out = new Float32Array(x.length);
  const pre = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) pre[i + 1] = pre[i] + x[i];
  for (let i = 0; i < x.length; i++) {
    const a = Math.max(0, i - r),
      b = Math.min(x.length, i + r + 1);
    out[i] = (pre[b] - pre[a]) / (b - a);
  }
  return out;
}

function syllableBand(x: Float32Array): Float32Array {
  const fast = boxMean(x, 2),
    slow = boxMean(x, 15);
  return fast.map((v, i) => v - slow[i]);
}

function corrAt(x: Float32Array, y: Float32Array, lag: number, from: number, to: number): number {
  // corr(x[i], y[i + lag]) на общем участке [from, to).
  let sx = 0,
    sy = 0,
    n = 0;
  for (let i = from; i < to; i++) {
    const j = i + lag;
    if (j < 0 || j >= y.length) continue;
    sx += x[i];
    sy += y[j];
    n++;
  }
  if (n < 50) return 0;
  const mx = sx / n,
    my = sy / n;
  let cxy = 0,
    cxx = 0,
    cyy = 0;
  for (let i = from; i < to; i++) {
    const j = i + lag;
    if (j < 0 || j >= y.length) continue;
    const a = x[i] - mx,
      b = y[j] - my;
    cxy += a * b;
    cxx += a * a;
    cyy += b * b;
  }
  return cxy / Math.sqrt(cxx * cyy + 1e-12);
}

export interface AvSync {
  /** Время звука минус время кадра для одного и того же события, с. Кадры звука [s, e] — это кадры [s − offset, e − offset]. */
  offset: number;
  corr: number;
}

/**
 * Оценка сдвига. null — мало кадров или речи: тогда считаем, что сдвига нет.
 * Окно оценки — только участок, где есть кадры трекинга (по краям записи их может не быть).
 */
export function estimateAvOffset(frames: LipFrame[], samples: Float32Array, sampleRate: number): AvSync | null {
  const env = audioEnvelope(samples, sampleRate);
  if (env.length < 100) return null;
  const open = openness(frames, env.length);
  if (!open) return null;
  // Полоса слогов: сглаживание 50 мс убирает дрожь, вычитание среднего за 0.3 с — медленный дрейф громкости и позы.
  const mouth = syllableBand(open);
  const loud = syllableBand(env);
  const first = Math.max(0, Math.ceil(frames[0].t / HOP));
  const last = Math.min(env.length, Math.floor(frames[frames.length - 1].t / HOP));
  const maxLag = Math.round(MAX_LAG / HOP);
  let best = -1,
    bestLag = 0;
  const corr: number[] = [];
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const c = corrAt(mouth, loud, lag, first, last);
    corr.push(c);
    if (c > best) {
      best = c;
      bestLag = lag;
    }
  }
  if (best < MIN_CORR) return null;
  // Уточняем пик параболой по соседям.
  const k = bestLag + maxLag;
  let frac = 0;
  if (k > 0 && k < corr.length - 1) {
    const d = corr[k - 1] - 2 * corr[k] + corr[k + 1];
    if (d < 0) frac = (0.5 * (corr[k - 1] - corr[k + 1])) / d;
  }
  return { offset: +((bestLag + frac) * HOP - NATURAL_LAG).toFixed(3), corr: +best.toFixed(3) };
}
