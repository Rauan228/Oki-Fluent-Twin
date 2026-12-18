// Стенд губ: подбор модели «округление vs губа к зубам» и порогов языка на обучающих спикерах.
//   npx tsx scripts/lips/calibrate.mts [--timing=prior]
// Печатает коэффициенты для VISEME_CONFIG.labial и кривую порога языка для /θ ð/.

import { framesIn, labialVector, lipNorm, windowFeatures, type WindowFeatures } from "../../src/lib/visemes";
import { auc, HELD_OUT, loadFrames, loadLabels, soundSpan, type Timing } from "./common";

const timing = (process.argv.find((a) => a.startsWith("--timing="))?.slice(9) ?? "prior") as Timing;
const rows: { x: WindowFeatures; l: ReturnType<typeof loadLabels>[number] }[] = [];
for (const l of loadLabels()) {
  if (HELD_OUT.has(l.speaker)) continue;
  const frames = loadFrames(l.clip);
  if (!frames) continue;
  const s = soundSpan(l, timing);
  const win = framesIn(frames, s.start, s.end);
  if (win.length) rows.push({ x: windowFeatures(win, lipNorm(frames)), l });
}

// Логистическая регрессия (стандартизация, L2, градиентный спуск), классы взвешены поровну.
function fit(name: string, sel: typeof rows, target: (l: (typeof rows)[number]["l"]) => boolean) {
  const X = sel.map((r) => labialVector(r.x));
  const y = sel.map((r) => (target(r.l) ? 1 : 0));
  const d = X[0].length;
  const mu = Array.from({ length: d }, (_, j) => X.reduce((s, x) => s + x[j], 0) / X.length);
  const sd = Array.from({ length: d }, (_, j) => Math.sqrt(X.reduce((s, x) => s + (x[j] - mu[j]) ** 2, 0) / X.length) || 1);
  const Z = X.map((x) => x.map((v, j) => (v - mu[j]) / sd[j]));
  const pos = y.filter((v) => v).length;
  const wt = y.map((v) => (v ? 0.5 / pos : 0.5 / (y.length - pos)));
  let w = new Array(d).fill(0),
    b = 0;
  for (let it = 0; it < 4000; it++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    Z.forEach((z, i) => {
      const p = 1 / (1 + Math.exp(-(b + z.reduce((s, v, j) => s + w[j] * v, 0))));
      const e = (p - y[i]) * wt[i];
      gb += e;
      z.forEach((v, j) => (gw[j] += e * v));
    });
    w = w.map((v, j) => v - 0.5 * (gw[j] + 0.01 * v));
    b -= 0.5 * gb;
  }
  const wRaw = w.map((v, j) => v / sd[j]);
  const bRaw = b - w.reduce((s, v, j) => s + (v * mu[j]) / sd[j], 0);
  const prob = (x: number[]) => 1 / (1 + Math.exp(-(bRaw + x.reduce((s, v, j) => s + wRaw[j] * v, 0))));
  const ps = X.map(prob);
  console.log(`${name}: ${sel.length} окон (положительных ${pos}), AUC на обучении ${auc(ps.filter((_, i) => y[i]), ps.filter((_, i) => !y[i])).toFixed(3)}`);
  console.log(`${name}: { b: ${bRaw.toFixed(3)}, w: [${wRaw.map((v) => v.toFixed(3)).join(", ")}] },`);
}
// «губа к зубам» против «округление»: окна, где реально звучит /w/ или /v/.
fit("labial", rows.filter((r) => ["w", "v"].includes(r.l.realized) && ["w", "v"].includes(r.l.expected)), (l) => l.realized === "v");
// «губа к зубам» против нейтральных губ: [f v] против [θ ð s t].
fit("contact", rows.filter((r) => ["f", "v", "θ", "ð", "s", "t"].includes(r.l.realized) && r.l.expected !== "w"), (l) => l.realized === "f" || l.realized === "v");

// Язык: пик tongueMid на /θ ð/ правильных vs заместителях [s t f], только где пикселям можно верить.
const th = rows.filter((r) => (r.l.expected === "θ" || r.l.expected === "ð") && r.x.pix >= 0.5 && r.x.tongueMid !== undefined);
const tp = th.filter((r) => r.l.correct).map((r) => r.x.tongueMid!);
const tn = th.filter((r) => !r.l.correct).map((r) => r.x.tongueMid!);
console.log(`\\nязык: правильных ${tp.length}, заместителей ${tn.length}, AUC ${auc(tp, tn).toFixed(2)}`);
for (const t of [0.02, 0.05, 0.08, 0.1, 0.15, 0.2, 0.3])
  console.log(`  порог ${t}: язык виден на ${tp.filter((v) => v >= t).length}/${tp.length} правильных, на ${tn.filter((v) => v >= t).length}/${tn.length} заместителях`);
