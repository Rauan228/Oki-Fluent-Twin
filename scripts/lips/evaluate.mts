// Стенд губ, шаг 2: метрики «до» и «после» на разметке (scripts/lips/labels.json) и кадрах из extract.mts.
//
// Весь стенд по порядку (данные — в ~/oki-lipdata, источники — ~/oki-lipdata/SOURCES.md; PY=~/oki-lipdata/venv/bin/python):
//   $PY -I scripts/lips/fetch_grid.py s1 s2 …; $PY -I scripts/lips/fetch_vidtimit.py fadg0 …; $PY -I scripts/lips/fetch_yt.py
//   $PY -I scripts/lips/prep_clips.py          — видео без звука + WAV 16 кГц + CTC-время слов
//   npx tsx scripts/lips/extract.mts --crops   — кадры LipFrame тем же кодом, что камера (headless Chromium)
//   $PY -I scripts/lips/make_labels.py         — labels.json (+ overrides.json — ручные решения)
//   npx tsx scripts/lips/calibrate.mts         — коэффициенты VISEME_CONFIG.labial/contact, кривая порога языка
//   npx tsx scripts/lips/evaluate.mts          — эта таблица; avsync.mts — точность оценки сдвига звук/видео
//   npx tsx scripts/lips/remeasure.mts         — пересчёт пикселей рта по вырезкам после правки lipFeatures.ts
//   npx tsx scripts/lips/sheet.mts <id> <от> <до> — лист вырезок рта с классами пикселей для глазной проверки
//   npx tsx scripts/lips/evaluate.mts [--timing=prior|even|ref] [--offset=0.1] [--all]
// «До» — прежний scoreViseme (baseline-visemes.ts: среднее по окну, пороги «на глаз», слово делится поровну).
// «После» — src/lib/visemes.ts (пик в расширенном окне, норма спикера, пиксели рта), тайминг --timing.
// --offset — искусственный сдвиг кадров (проверка устойчивости к рассинхрону), --sync — оценивать сдвиг по записи и вычитать.
// Решение: ok → «верно», вердикт ошибки → «ошибка», unknown → «не решено». Ошибка — положительный класс.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { estimateAvOffset } from "../../src/lib/avsync";
import { framesIn, scoreViseme } from "../../src/lib/visemes";
import type { LipFrame } from "../../src/lib/types";
import * as base from "./baseline-visemes";
import { auc, DATA, HELD_OUT, loadFrames, loadLabels, pct, soundSpan, type Label, type Timing } from "./common";

const args = process.argv.slice(2);
const opt = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const timing = (opt("timing") ?? "prior") as Timing;
const shift = Number(opt("offset") ?? 0);
const sync = args.includes("--sync");

type Dec = "ok" | "wrong" | "none";
interface Row {
  l: Label;
  old: Dec;
  oldScore?: number;
  now: Dec;
  nowScore?: number;
  verdict: string;
}
const dec = (v?: string): Dec => (!v || v === "unknown" ? "none" : v === "ok" ? "ok" : "wrong");

function readWav(p: string): Float32Array {
  const b = readFileSync(p);
  let o = 12;
  while (o < b.length - 8) {
    const size = b.readUInt32LE(o + 4);
    if (b.toString("ascii", o, o + 4) === "data") {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
      return out;
    }
    o += 8 + size;
  }
  return new Float32Array(0);
}

const offsets = new Map<string, number>();
function clipFrames(clip: string): { frames: LipFrame[]; off: number } | null {
  const f0 = loadFrames(clip);
  if (!f0) return null;
  const frames = shift ? f0.map((f) => ({ ...f, t: f.t + shift })) : f0;
  if (!sync) return { frames, off: 0 };
  if (!offsets.has(clip)) offsets.set(clip, estimateAvOffset(frames, readWav(join(DATA, "clips", `${clip}.wav`)), 16000)?.offset ?? 0);
  return { frames, off: offsets.get(clip)! };
}

const rows: Row[] = [];
for (const l of loadLabels()) {
  if (!["w", "v", "θ", "ð"].includes(l.expected)) continue;
  const c = clipFrames(l.clip);
  if (!c) continue;
  // «До»: слово поровну, среднее по окну.
  const even = soundSpan(l, "even");
  const o = base.scoreViseme(l.expected, base.framesIn(c.frames, even.start, even.end));
  const s = soundSpan(l, timing);
  const n = scoreViseme(l.expected, framesIn(c.frames, s.start - c.off, s.end - c.off), c.frames);
  rows.push({ l, old: dec(o?.verdict), oldScore: o?.score, now: dec(n?.verdict), nowScore: n?.score, verdict: n?.verdict ?? "—" });
}

function metrics(rs: Row[], key: "old" | "now") {
  const wrong = rs.filter((r) => !r.l.correct);
  const right = rs.filter((r) => r.l.correct);
  const flagged = rs.filter((r) => r[key] === "wrong");
  const okd = rs.filter((r) => r[key] === "ok");
  const sc = (r: Row) => (key === "old" ? r.oldScore : r.nowScore);
  const s1 = right.map(sc).filter((x): x is number => x !== undefined);
  const s0 = wrong.map(sc).filter((x): x is number => x !== undefined);
  return {
    cover: rs.filter((r) => r[key] !== "none").length / Math.max(1, rs.length),
    pW: flagged.filter((r) => !r.l.correct).length / flagged.length,
    rW: wrong.filter((r) => r[key] === "wrong").length / wrong.length,
    pO: okd.filter((r) => r.l.correct).length / okd.length,
    rO: right.filter((r) => r[key] === "ok").length / right.length,
    auc: auc(s1, s0),
  };
}

const fmt = (m: ReturnType<typeof metrics>) => `${pct(m.cover).padStart(4)} ${pct(m.pW).padStart(4)} ${pct(m.rW).padStart(4)} ${pct(m.pO).padStart(4)} ${pct(m.rO).padStart(4)} ${Number.isFinite(m.auc) ? m.auc.toFixed(2) : " —"}`;
console.log(`тайминг ${timing}${shift ? `, сдвиг кадров ${shift} с` : ""}${sync ? ", с оценкой сдвига" : ""}`);
console.log("звук  выборка        верно ошибка(реальн.) |  ДО: охв  P(ош) R(ош) P(ок) R(ок) AUC | ПОСЛЕ: охв  P(ош) R(ош) P(ок) R(ок) AUC");
const parts: [string, (r: Row) => boolean][] = [
  ["обучение", (r) => !HELD_OUT.has(r.l.speaker)],
  ["отложенные", (r) => HELD_OUT.has(r.l.speaker)],
];
for (const snd of ["w", "v", "θ", "ð"]) {
  for (const [name, f] of parts) {
    const rs = rows.filter((r) => r.l.expected === snd && f(r));
    if (!rs.length) continue;
    const nr = rs.filter((r) => r.l.correct).length;
    const nw = rs.length - nr;
    const real = rs.filter((r) => !r.l.correct && !r.l.proxy).length;
    console.log(`/${snd}/  ${name.padEnd(11)} ${String(nr).padStart(5)} ${String(nw).padStart(5)} (${real})      | ${fmt(metrics(rs, "old"))} | ${fmt(metrics(rs, "now"))}`);
  }
}
if (args.includes("--verdicts")) {
  const c = new Map<string, number>();
  for (const r of rows) c.set(`${r.l.expected} ${r.l.correct ? "верно" : `ош(${r.l.realized})`} → ${r.verdict}`, (c.get(`${r.l.expected} ${r.l.correct ? "верно" : `ош(${r.l.realized})`} → ${r.verdict}`) ?? 0) + 1);
  for (const [k, v] of [...c].sort()) console.log(`  ${k}: ${v}`);
}
