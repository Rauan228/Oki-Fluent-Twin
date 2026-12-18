import type { FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import { BLENDSHAPE_KEYS, type BlendshapeKey, type LipFrame, type MouthPixels } from "./types";

// Признаки губ из кадра: одна функция для камеры (camera.ts) и офлайн-прогона на видео (scripts/lips).
// Модуль не тянет ничего, кроме типов, чтобы стенд мог отдать его браузеру как есть.

// Внешний и внутренний контур губ (индексы сетки MediaPipe Face Mesh). Порядок: левый угол, низ, правый угол, верх.
export const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
export const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const LIP_IDS = [...LIPS_OUTER, ...LIPS_INNER];
const N = LIPS_OUTER.length;

export interface Detection {
  bs: LipFrame["bs"];
  lips: number[];
  mouth?: MouthPixels;
}

/** Холст для вырезки рта: маленький, чтобы на телефоне не читать весь кадр с GPU. */
export interface MouthProbe {
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  /** Последняя вырезка — для отладки стенда. */
  last?: { data: Uint8ClampedArray; w: number; h: number; poly: number[] };
}

export const CROP_W = 64;

export function createMouthProbe(): MouthProbe | null {
  try {
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(CROP_W, CROP_W) : document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false }) as MouthProbe["ctx"] | null;
    return ctx ? { ctx } : null;
  } catch {
    return null;
  }
}

/** Кадр трекинга → контур губ, blendshapes и (если есть источник) пиксели рта. */
export function extractLipFrame(
  res: FaceLandmarkerResult,
  source?: { image: CanvasImageSource; width: number; height: number; probe: MouthProbe | null },
): Detection | null {
  const face = res.faceLandmarks?.[0];
  if (!face) return null;
  const lips: number[] = [];
  for (const i of LIP_IDS) lips.push(+face[i].x.toFixed(4), +face[i].y.toFixed(4));
  const bs: LipFrame["bs"] = {};
  for (const c of res.faceBlendshapes?.[0]?.categories ?? []) {
    if ((BLENDSHAPE_KEYS as readonly string[]).includes(c.categoryName)) bs[c.categoryName as BlendshapeKey] = +c.score.toFixed(3);
  }
  let mouth: MouthPixels | undefined;
  if (source?.probe && source.width > 0) {
    try {
      mouth = measureMouth(source.probe, source.image, source.width, source.height, lips);
    } catch {
      mouth = undefined;
    }
  }
  return mouth ? { bs, lips, mouth } : { bs, lips };
}

/** Вырезает область рта в маленький холст и считает доли языка, зубов и тёмной полости. */
export function measureMouth(probe: MouthProbe, image: CanvasImageSource, width: number, height: number, lips: number[]): MouthPixels | undefined {
  let x0 = 1,
    x1 = 0,
    y0 = 1,
    y1 = 0;
  for (let i = 0; i < N; i++) {
    x0 = Math.min(x0, lips[i * 2]);
    x1 = Math.max(x1, lips[i * 2]);
    y0 = Math.min(y0, lips[i * 2 + 1]);
    y1 = Math.max(y1, lips[i * 2 + 1]);
  }
  const mouthPx = (x1 - x0) * width;
  if (mouthPx < 12) return undefined;
  // Поля: по бокам щёки, сверху и снизу кожа — эталон цвета кожи.
  const padX = (x1 - x0) * 0.12;
  const padY = (y1 - y0) * 0.45 + (x1 - x0) * 0.05;
  const sx = Math.max(0, (x0 - padX) * width);
  const sy = Math.max(0, (y0 - padY) * height);
  const sw = Math.min(width, (x1 + padX) * width) - sx;
  const sh = Math.min(height, (y1 + padY) * height) - sy;
  if (sw < 4 || sh < 4) return undefined;
  const w = CROP_W;
  const h = Math.max(16, Math.min(CROP_W, Math.round((CROP_W * sh) / sw)));
  const { ctx } = probe;
  if (ctx.canvas.height !== h) ctx.canvas.height = h;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  // Контуры губ в координатах вырезки.
  const poly: number[] = [];
  for (let i = 0; i < N * 2; i++) {
    poly.push(((lips[i * 2] * width - sx) / sw) * w, ((lips[i * 2 + 1] * height - sy) / sh) * h);
  }
  probe.last = { data, w, h, poly };
  return analyzeMouth(data, w, h, poly, mouthPx);
}

/** Заливка многоугольника по строкам (чётность пересечений в центрах пикселей): дешевле, чем проверка каждой точки. */
function fillPolygon(poly: number[], from: number, w: number, h: number, out: Uint8Array, value: number) {
  const xs: number[] = [];
  for (let y = 0; y < h; y++) {
    const py = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = N - 1; i < N; j = i++) {
      const xi = poly[(from + i) * 2],
        yi = poly[(from + i) * 2 + 1];
      const xj = poly[(from + j) * 2],
        yj = poly[(from + j) * 2 + 1];
      if (yi > py !== yj > py) xs.push(((xj - xi) * (py - yi)) / (yj - yi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - 0.5)),
        b = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = a; x <= b; x++) out[y * w + x] = value;
    }
  }
}

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = Float32Array.from(a).sort();
  return s[s.length >> 1];
}

/**
 * Пороги классов пикселей (подобраны на вырезках стенда scripts/lips). Цвет относительный, поэтому не зависит от общей яркости:
 * яркость — к губам, «теплота» (R−B)/(R+G+B) — к коже. Зубы белые и холодные, язык и кайма губ тёплые, полость тёмная.
 */
export const PIXEL_CONFIG = {
  /** Темнее губ в столько раз — полость рта. */
  darkRel: 0.55,
  /** Зубы: теплота меньше этой доли от теплоты кожи… */
  teethWarm: 0.65,
  /** …и не темнее губ. */
  teethLum: 0.85,
  /** Очень светлое и не слишком тёплое — тоже зубы (тёплый свет розовит зубы). */
  teethWarmBright: 0.85,
  teethBright: 1.35,
  /** Язык: тёплый, как кожа или губы, и не в тени. */
  tongueLum: 0.6,
};

/**
 * Чистая функция над пикселями вырезки (RGBA) — её же гоняет стенд на сохранённых вырезках.
 * poly — 20 точек внешнего и 20 внутреннего контура в координатах вырезки.
 * mask — только для отладки: 1 губы, 2 кожа, 3 полость, 4 зубы, 5 язык, 6 прочее внутри рта.
 */
export function analyzeMouth(data: Uint8ClampedArray, w: number, h: number, poly: number[], mouthPx: number, mask?: Uint8Array): MouthPixels {
  const c = PIXEL_CONFIG;
  const lipY: number[] = [],
    lipR: number[] = [],
    skinY: number[] = [],
    skinR: number[] = [],
    skinW: number[] = [];
  const inner: number[] = [];
  // 2 — внутри внешнего контура (губы), 1 — внутри внутреннего (просвет).
  const region = new Uint8Array(w * h);
  fillPolygon(poly, 0, w, h, region, 2);
  fillPolygon(poly, N, w, h, region, 1);
  const isIn = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const r = data[o],
        g = data[o + 1],
        b = data[o + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const red = r / Math.max(1, r + g + b);
      const reg = region[y * w + x];
      if (reg === 1) {
        inner.push(o);
        isIn[y * w + x] = 1;
      } else if (reg === 2) {
        lipY.push(lum);
        lipR.push(red);
        if (mask) mask[o >> 2] = 1;
      } else {
        if (mask) mask[o >> 2] = 2;
        skinY.push(lum);
        skinR.push(red);
        skinW.push((r - b) / Math.max(1, r + g + b));
      }
    }
  }
  const Ylip = Math.max(1, median(lipY));
  const Rlip = median(lipR);
  const Rskin = median(skinR);
  const Yskin = median(skinY);
  const Wskin = Math.max(0.02, median(skinW));
  // Границы просвета по столбцам и по ширине: «центр» — средние 60 % ширины, без уголков рта.
  const colTop = new Int16Array(w).fill(h),
    colBot = new Int16Array(w).fill(-1);
  let minX = w,
    maxX = -1;
  for (const o of inner) {
    const i = o >> 2,
      x = i % w,
      y = (i / w) | 0;
    if (y < colTop[x]) colTop[x] = y;
    if (y > colBot[x]) colBot[x] = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const cA = minX + (maxX - minX) * 0.2,
    cB = maxX - (maxX - minX) * 0.2;
  const cls = new Uint8Array(w * h);
  let tongue = 0,
    teeth = 0,
    dark = 0,
    teethTop = 0,
    nTop = 0,
    tongueMid = 0,
    nMid = 0;
  for (const o of inner) {
    const r = data[o],
      g = data[o + 1],
      b = data[o + 2];
    const i = o >> 2,
      x = i % w,
      y = (i / w) | 0;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const warm = (r - b) / Math.max(1, r + g + b) / Wskin;
    const isTop = y * 2 < colTop[x] + colBot[x];
    // Ядро: все четыре соседа внутри просвета — край просвета часто занят влажной каймой губ, а не языком.
    const core = x > 0 && x < w - 1 && isIn[i - 1] && isIn[i + 1] && isIn[i - w] && isIn[i + w];
    const isMid = core && x >= cA && x <= cB;
    if (isTop) nTop++;
    if (isMid) nMid++;
    let k = 6;
    if (lum < Ylip * c.darkRel) {
      dark++;
      k = 3;
    } else if (warm < c.teethWarm || (warm < c.teethWarmBright && lum > Ylip * c.teethBright)) {
      if (lum >= Ylip * c.teethLum) {
        teeth++;
        if (isTop) teethTop++;
        k = 4;
      }
    } else if (lum >= Ylip * c.tongueLum) {
      tongue++;
      if (isMid) tongueMid++;
      k = 5;
    }
    cls[i] = k;
    if (mask) mask[i] = k;
  }
  // Кончик языка на линии зубов: в центральном столбце сверху вниз — зубы, сразу под ними язык, и над языком нет тёмной
  // полости. На открытой гласной между верхними зубами и языком видна полость, на /s t/ языка нет вовсе.
  let tipCols = 0,
    cols = 0;
  for (let x = Math.ceil(cA); x <= cB; x++) {
    if (colBot[x] - colTop[x] < 1) continue;
    cols++;
    let sawTeeth = false;
    for (let y = colTop[x]; y <= colBot[x]; y++) {
      const k = cls[y * w + x];
      if (k === 3) break;
      if (k === 4) sawTeeth = true;
      // Нижние 2 пикселя столбца — влажная кайма нижней губы, а не язык.
      else if (k === 5 && sawTeeth && y <= colBot[x] - 2) {
        tipCols++;
        break;
      }
    }
  }
  const n = inner.length;
  const share = (v: number, d: number) => (d ? +(v / d).toFixed(3) : 0);
  return {
    n,
    tongue: share(tongue, n),
    teeth: share(teeth, n),
    dark: share(dark, n),
    teethTop: share(teethTop, nTop),
    tongueMid: share(tongueMid, nMid),
    tongueTip: share(tipCols, cols),
    px: Math.round(mouthPx),
    lum: +(Ylip / 255).toFixed(3),
    contrast: +((Rlip - Rskin) * 10).toFixed(3),
    skin: +(Yskin / 255).toFixed(3),
  };
}
