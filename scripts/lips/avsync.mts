// Стенд губ: проверка оценки сдвига звук/видео (src/lib/avsync.ts) на клипах с известным сдвигом.
//   npx tsx scripts/lips/avsync.mts [--join=3]
// Клипы GRID и YouTube считаем синхронными; сдвигаем кадры на δ и смотрим, найдёт ли оценка −δ.
// --join=N — склеить N клипов одного спикера (запись в приложении 5–15 с, клип GRID — 3 с).

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { estimateAvOffset } from "../../src/lib/avsync";
import type { LipFrame } from "../../src/lib/types";
import { DATA, HELD_OUT, loadFrames } from "./common";

function readWav(p: string): Float32Array {
  const b = readFileSync(p);
  let o = 12;
  while (o < b.length - 8) {
    const id = b.toString("ascii", o, o + 4);
    const size = b.readUInt32LE(o + 4);
    if (id === "data") {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
      return out;
    }
    o += 8 + size;
  }
  throw new Error("no data chunk");
}

const join_ = Number(process.argv.find((a) => a.startsWith("--join="))?.slice(7) ?? 1);
const clips = readdirSync(join(DATA, "clips"))
  .filter((f) => f.endsWith(".wav"))
  .map((f) => f.slice(0, -4))
  .filter((c) => loadFrames(c)?.length);
const speakerOf = (c: string) => (c.startsWith("g_") ? `grid-${c.split("_")[1]}` : c.replace(/_[\d.]+$/, ""));

// Группы по спикеру → записи из join_ клипов подряд.
const groups = new Map<string, string[]>();
for (const c of clips) groups.set(speakerOf(c), [...(groups.get(speakerOf(c)) ?? []), c]);
const recs: { spk: string; frames: LipFrame[]; audio: Float32Array }[] = [];
for (const [spk, list] of groups) {
  for (let i = 0; i + join_ <= list.length; i += join_) {
    let t0 = 0;
    const frames: LipFrame[] = [];
    const parts: Float32Array[] = [];
    for (const c of list.slice(i, i + join_)) {
      const a = readWav(join(DATA, "clips", `${c}.wav`));
      for (const f of loadFrames(c)!) frames.push({ ...f, t: f.t + t0 });
      parts.push(a);
      t0 += a.length / 16000;
    }
    const audio = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) {
      audio.set(p, o);
      o += p.length;
    }
    recs.push({ spk, frames, audio });
  }
}

const SHIFTS = [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2];
for (const part of ["обучение", "отложенные"]) {
  const errs: number[] = [];
  let none = 0;
  const raw0: number[] = [];
  for (const r of recs) {
    if ((part === "отложенные") !== (HELD_OUT.has(r.spk) || HELD_OUT.has(r.spk.replace(/^y_/, "")))) continue;
    for (const d of SHIFTS) {
      const est = estimateAvOffset(r.frames.map((f) => ({ ...f, t: f.t + d })), r.audio, 16000);
      if (!est) {
        none++;
        continue;
      }
      if (d === 0) raw0.push(est.offset);
      errs.push(Math.abs(est.offset - -d));
    }
  }
  errs.sort((a, b) => a - b);
  raw0.sort((a, b) => a - b);
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  console.log(
    `${part}: записей×сдвигов ${errs.length + none}, без оценки ${none}; ошибка медиана ${(q(errs, 0.5) * 1000).toFixed(0)} мс, 80% ≤ ${(q(errs, 0.8) * 1000).toFixed(0)} мс, ≤40 мс ${Math.round((100 * errs.filter((e) => e <= 0.04).length) / Math.max(1, errs.length))}%; ` +
      `сдвиг на синхронных: медиана ${(q(raw0, 0.5) * 1000).toFixed(0)} мс (${(q(raw0, 0.1) * 1000).toFixed(0)}…${(q(raw0, 0.9) * 1000).toFixed(0)})`,
  );
}
