import type { LipFrame, LipVerdict } from "./types";

/**
 * Губы vs визема (ТЗ §9.2). Модели и пороги подобраны стендом scripts/lips на видео носителей (GRID, VidTIMIT, уроки
 * произношения; ошибки — нарочные у преподавателя и звуки-заместители) и проверены на спикерах, которых не было при подборе.
 */
export const VISEME_CONFIG = {
  /** Окно звука: губы занимают позицию раньше звука (lead) и держат её чуть дольше (lag), с. */
  window: { lead: 0.08, lag: 0.04, min: 0.16 },
  /**
   * Логистическая модель «губа к зубам» против «округление»: b + Σ w·[round, narrow, lowThin, gapMin, jaw].
   * round — pucker/funnel, narrow — насколько рот уже обычного, lowThin — насколько нижняя губа тоньше обычного
   * (подвёрнута), gapMin — самый узкий просвет в толщинах верхней губы.
   */
  labial: { b: 0.342, w: [-4.042, -15.99, 15.437, 1.452, 1.433] },
  /** Та же форма, «губа к зубам» против нейтральных губ ([f v] против [θ ð s t]) — для /θ/→/f/ и «губа не дошла» на /v/. */
  contact: { b: 0.497, w: [0.971, -1.828, 2.904, -1.829, 5.287] },
  /** Запасной признак из blendshapes: нижняя губа подвёрнута (rollLower) при слабом округлении. У живых лиц редок. */
  roll: { lipTeeth: 0.28, maxRound: 0.25 },
  /** Вероятности модели: выше ok — визема верная, выше wrong — уверенная ошибка, между — «не разглядели». */
  w: { ok: 0.5, wrong: 0.65 },
  v: { ok: 0.5, wrong: 0.65, roundMin: 0.12, noContact: 0.3 },
  th: { tongueOk: 0.4, tongueNo: 0.05, teethSeen: 0.2, narrowGap: 1.5, lipTeeth: 0.85, minPix: 0.5 },
  /** Пиксели рта годятся: ширина рта в кадре, свет, губы отличимы от кожи. */
  pixels: { minPx: 60, minLum: 0.16, minContrast: 0.08, minArea: 10 },
};

export interface LipScore {
  score?: number;
  verdict: LipVerdict;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Кадры окна звука с запасом: артикуляция опережает звук, а короткому звуку нужна пара кадров. */
export function framesIn(frames: LipFrame[], start: number, end: number): LipFrame[] {
  const c = VISEME_CONFIG.window;
  let a = start - c.lead;
  let b = end + c.lag;
  if (b - a < c.min) {
    const pad = (c.min - (b - a)) / 2;
    a -= pad;
    b += pad;
  }
  return frames.filter((f) => f.t >= a && f.t <= b);
}

// --- признаки кадра ---

const N = 20;
const pt = (lips: number[], k: number): [number, number] => [lips[k * 2], lips[k * 2 + 1]];
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Геометрия губ в координатах кадра: ширина рта, просвет, видимая толщина губ. */
export function lipGeometry(lips: number[]) {
  const left = pt(lips, 0),
    right = pt(lips, 10);
  // Нижняя и верхняя губа: центр и две соседние точки — меньше шума от одной точки.
  const lower = (dist(pt(lips, 5), pt(lips, N + 5)) + dist(pt(lips, 4), pt(lips, N + 4)) + dist(pt(lips, 6), pt(lips, N + 6))) / 3;
  const upper = (dist(pt(lips, 15), pt(lips, N + 15)) + dist(pt(lips, 14), pt(lips, N + 14)) + dist(pt(lips, 16), pt(lips, N + 16))) / 3;
  const gap = (dist(pt(lips, N + 15), pt(lips, N + 5)) + dist(pt(lips, N + 14), pt(lips, N + 6)) + dist(pt(lips, N + 16), pt(lips, N + 4))) / 3;
  return { width: dist(left, right), lower, upper, gap };
}

/** Норма спикера по всей записи: медианы ширины рта и толщины губ. Признаки окна считаем относительно неё. */
export interface LipNorm {
  width: number;
  lower: number;
  upper: number;
}

function median(a: number[]) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}

export function lipNorm(frames: LipFrame[]): LipNorm | undefined {
  const g = frames.filter((f) => f.lips?.length === 80).map((f) => lipGeometry(f.lips!));
  if (g.length < 5) return undefined;
  return { width: median(g.map((x) => x.width)), lower: median(g.map((x) => x.lower)), upper: median(g.map((x) => x.upper)) };
}

export function pixelsOk(f: LipFrame): boolean {
  const m = f.mouth;
  const c = VISEME_CONFIG.pixels;
  return !!m && m.px >= c.minPx && m.lum >= c.minLum && m.contrast >= c.minContrast;
}

export interface FrameFeatures {
  round: number;
  roll: number;
  jaw: number;
  /** Насколько рот уже обычного (0 — как обычно, 0.2 — на 20 % уже). */
  narrow?: number;
  /** Насколько нижняя губа тоньше обычного — подвёрнута под зубы. */
  lowThin?: number;
  /** Просвет между губами в толщинах верхней губы. */
  gap?: number;
  teethTop?: number;
  teeth?: number;
  tongue?: number;
  tongueMid?: number;
  tongueTip?: number;
  dark?: number;
  /** Площадь просвета в пикселях вырезки. */
  area?: number;
}

export function frameFeatures(f: LipFrame, norm?: LipNorm): FrameFeatures {
  const bs = f.bs;
  const out: FrameFeatures = {
    round: (bs.mouthPucker ?? 0) * 0.6 + (bs.mouthFunnel ?? 0) * 0.4,
    roll: bs.mouthRollLower ?? 0,
    jaw: bs.jawOpen ?? 0,
  };
  if (norm && f.lips?.length === 80) {
    const g = lipGeometry(f.lips);
    out.narrow = 1 - g.width / norm.width;
    out.lowThin = 1 - g.lower / norm.lower;
    out.gap = g.gap / norm.upper;
  }
  if (pixelsOk(f)) {
    const m = f.mouth!;
    out.area = m.n;
    out.teethTop = m.teethTop;
    out.teeth = m.teeth;
    out.tongue = m.tongue;
    out.tongueMid = m.tongueMid;
    out.tongueTip = m.tongueTip;
    out.dark = m.dark;
  }
  return out;
}

/** Пик по окну: максимум среднего двух соседних кадров — одиночный выброс трекинга не считается. */
export function peak(values: number[]): number {
  if (!values.length) return 0;
  if (values.length === 1) return values[0];
  let best = -Infinity;
  for (let i = 1; i < values.length; i++) best = Math.max(best, (values[i] + values[i - 1]) / 2);
  return best;
}

/** Признаки окна звука: пики по кадрам. Поля без данных (нет контура или пикселей) — undefined. */
export interface WindowFeatures {
  round: number;
  roll: number;
  jaw: number;
  narrow?: number;
  lowThin?: number;
  /** Самый узкий просвет в окне. */
  gapMin?: number;
  teethTop?: number;
  tongueMid?: number;
  tongueTip?: number;
  /** Пик языка на линии зубов только в кадрах с узким просветом (≤ th.narrowGap): на открытой гласной язык виден всегда. */
  tongueNarrow?: number;
  /** Были ли кадры с узким просветом и видными зубами — есть где искать язык. */
  teethNarrow?: number;
  dark?: number;
  /** Доля кадров окна, где пикселям рта можно верить. */
  pix: number;
}

function narrowTongue(f: FrameFeatures[]): Pick<WindowFeatures, "tongueNarrow" | "teethNarrow"> {
  const g = VISEME_CONFIG.th.narrowGap;
  const nf = f.filter((x) => x.tongueTip !== undefined && x.gap !== undefined && x.gap <= g);
  if (!nf.length) return {};
  return { tongueNarrow: Math.max(...nf.map((x) => x.tongueTip!)), teethNarrow: Math.max(...nf.map((x) => x.teeth ?? 0)) };
}

export function windowFeatures(win: LipFrame[], norm?: LipNorm): WindowFeatures {
  const f = win.map((x) => frameFeatures(x, norm));
  const pk = (k: keyof FrameFeatures, sign = 1) => {
    const v = f.map((x) => x[k]).filter((x): x is number => typeof x === "number");
    return v.length ? sign * peak(v.map((x) => sign * x)) : undefined;
  };
  return {
    round: pk("round") ?? 0,
    roll: pk("roll") ?? 0,
    jaw: pk("jaw") ?? 0,
    narrow: pk("narrow"),
    lowThin: pk("lowThin"),
    gapMin: pk("gap", -1),
    teethTop: pk("teethTop"),
    tongueMid: pk("tongueMid"),
    tongueTip: pk("tongueTip"),
    ...narrowTongue(f),
    dark: pk("dark"),
    pix: win.length ? win.filter(pixelsOk).length / win.length : 0,
  };
}

/** Вектор признаков для модели «округление или губа к зубам» (порядок — как в VISEME_CONFIG.labial.w). */
export function labialVector(x: WindowFeatures): number[] {
  return [x.round, x.narrow ?? 0, x.lowThin ?? 0, x.gapMin ?? 1, x.jaw];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Вероятность, что губы в окне — «губа к зубам» (/v/), а не округление (/w/). */
export function lipTeethProb(x: WindowFeatures, m: { b: number; w: number[] } = VISEME_CONFIG.labial): number {
  const v = labialVector(x);
  return sigmoid(m.b + v.reduce((s, xi, i) => s + m.w[i] * xi, 0));
}

/**
 * Оценка губ на звуке. frames — кадры окна (framesIn), all — вся запись: по ней норма рта спикера.
 * score нет — оценить нечем (verdict "unknown"): тогда «Близость к двойнику» считается только по звуку.
 */
export function scoreViseme(phoneme: string, frames: LipFrame[], all?: LipFrame[]): LipScore | null {
  if (frames.length === 0) return null;
  const c = VISEME_CONFIG;
  const x = windowFeatures(frames, lipNorm(all && all.length ? all : frames));
  const pLT = lipTeethProb(x);
  const rollLT = x.roll >= c.roll.lipTeeth && x.round < c.roll.maxRound;
  const pct = (p: number) => Math.round(100 * clamp01(p));

  if (phoneme === "w") {
    const pRound = rollLT ? Math.min(1 - pLT, 0.2) : 1 - pLT;
    const verdict: LipVerdict = pRound >= c.w.ok ? "ok" : rollLT || pLT >= c.w.wrong ? "lip-teeth" : "unknown";
    return { score: pct(pRound), verdict };
  }
  if (phoneme === "v") {
    const p = rollLT ? Math.max(pLT, 0.8) : pLT;
    let verdict: LipVerdict = "unknown";
    if (p >= c.v.ok) verdict = "ok";
    else if (1 - p >= c.v.wrong) {
      if (x.round >= c.v.roundMin || (x.narrow ?? 0) > 0.05) verdict = "rounded";
      else if (lipTeethProb(x, c.contact) < c.v.noContact) verdict = "no-contact";
    }
    return { score: pct(p), verdict };
  }
  if (phoneme === "θ" || phoneme === "ð") {
    // θ → f: губа к зубам видна и без пикселей.
    const pC = lipTeethProb(x, c.contact);
    if (rollLT || pC >= c.th.lipTeeth) return { score: pct(1 - pC), verdict: "lip-teeth" };
    if (x.pix >= c.th.minPix && x.tongueNarrow !== undefined) {
      // Язык ищем, только пока рот почти закрыт и зубы видны; «нет языка» — только если искать было где.
      const t = x.tongueNarrow;
      const verdict: LipVerdict =
        t >= c.th.tongueOk ? "ok" : t <= c.th.tongueNo && (x.teethNarrow ?? 0) >= c.th.teethSeen && (x.tongueTip ?? 0) <= c.th.tongueNo ? "no-tongue" : "unknown";
      return verdict === "unknown" ? { verdict } : { score: pct(t / c.th.tongueOk), verdict };
    }
    // Пикселей нет или им нельзя верить (мелко, темно): язык не видим — не гадаем.
    // «Рот закрыт» по геометрии проверяли: на GRID срабатывает на верных /θ/ так же часто, как на ошибках.
    return { verdict: "unknown" };
  }
  return null;
}

/** Нормализованная форма «призрака» правильной виземы относительно ширины рта. */
export function ghostShape(phoneme: string): { rx: number; ry: number; label: string } {
  if (phoneme === "w") return { rx: 0.32, ry: 0.32, label: "губы трубочкой" };
  if (phoneme === "v") return { rx: 0.55, ry: 0.14, label: "нижняя губа к зубам" };
  return { rx: 0.48, ry: 0.22, label: "рот чуть приоткрыт" };
}
