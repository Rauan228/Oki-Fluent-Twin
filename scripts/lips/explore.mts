// Стенд губ: какие признаки различают правильный звук и ошибку (AUC по признаку, пик в окне).
//   npx tsx scripts/lips/explore.mts [--timing=prior|even|ref] [--all] [--source=grid|youtube]
// По умолчанию только обучающие спикеры (без HELD_OUT).

import { frameFeatures, framesIn, lipNorm, type FrameFeatures } from "../../src/lib/visemes";
import { auc, HELD_OUT, loadFrames, loadLabels, soundSpan, type Timing } from "./common";

const args = process.argv.slice(2);
const timing = (args.find((a) => a.startsWith("--timing="))?.slice(9) ?? "prior") as Timing;
const source = args.find((a) => a.startsWith("--source="))?.slice(9);
const all = args.includes("--all");

const KEYS: (keyof FrameFeatures)[] = ["round", "roll", "jaw", "narrow", "lowThin", "gap", "teethTop", "teeth", "tongue", "tongueMid", "dark", "area"];
type Agg = Record<string, number>;
const rows: { exp: string; correct: boolean; realized: string; agg: Agg }[] = [];
for (const l of loadLabels()) {
  if (!all && HELD_OUT.has(l.speaker)) continue;
  if (source && l.source !== source) continue;
  const frames = loadFrames(l.clip);
  if (!frames) continue;
  const span = soundSpan(l, timing);
  const win = framesIn(frames, span.start, span.end);
  if (!win.length) continue;
  const norm = lipNorm(frames);
  const feats = win.map((f) => frameFeatures(f, norm));
  const agg: Agg = {};
  for (const k of KEYS) {
    const v = feats.map((f) => f[k]).filter((x): x is number => typeof x === "number");
    if (!v.length) continue;
    agg[`max ${k}`] = Math.max(...v);
    agg[`min ${k}`] = Math.min(...v);
    agg[`avg ${k}`] = v.reduce((s, x) => s + x, 0) / v.length;
  }
  rows.push({ exp: l.expected, correct: l.correct, realized: l.realized, agg });
}

for (const exp of ["w", "v", "θ"]) {
  const r = rows.filter((x) => x.exp === exp);
  const pos = r.filter((x) => x.correct),
    neg = r.filter((x) => !x.correct);
  console.log(`\n/${exp}/: правильных ${pos.length}, ошибок ${neg.length} (${[...new Set(neg.map((x) => x.realized))].join(",")})`);
  const names = [...new Set(r.flatMap((x) => Object.keys(x.agg)))];
  const res = names
    .map((n) => {
      const p = pos.map((x) => x.agg[n]).filter((x) => x !== undefined);
      const q = neg.map((x) => x.agg[n]).filter((x) => x !== undefined);
      const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
      return { n, a: auc(p, q), np: p.length, nq: q.length, mp: med(p), mq: med(q) };
    })
    .filter((x) => Number.isFinite(x.a))
    .sort((x, y) => Math.abs(y.a - 0.5) - Math.abs(x.a - 0.5));
  for (const x of res.slice(0, 14))
    console.log(`  ${x.n.padEnd(14)} AUC ${x.a.toFixed(2)}  верно med ${x.mp?.toFixed(3)} (${x.np})  ошибка med ${x.mq?.toFixed(3)} (${x.nq})`);
}
