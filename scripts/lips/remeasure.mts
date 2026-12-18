// Стенд губ: пересчёт пиксельных признаков (LipFrame.mouth) по сохранённым вырезкам рта — после правки
// analyzeMouth не нужно заново гонять браузер. Вырезки — ровно то, что measureMouth отдал бы на этом кадре.
//   npx tsx scripts/lips/remeasure.mts

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeMouth } from "../../src/lib/lipFeatures";
import type { LipFrame } from "../../src/lib/types";
import { DATA } from "./common";

let n = 0;
for (const f of readdirSync(join(DATA, "crops"))) {
  const id = f.slice(0, -5);
  const fp = join(DATA, "frames", `${id}.json`);
  if (!existsSync(fp)) continue;
  const doc = JSON.parse(readFileSync(fp, "utf8")) as { frames: LipFrame[] };
  const crops = JSON.parse(readFileSync(join(DATA, "crops", f), "utf8")) as { t: number; w: number; h: number; poly: number[]; rgb: string }[];
  const byT = new Map(crops.map((c) => [c.t.toFixed(3), c]));
  for (const fr of doc.frames) {
    const c = byT.get(fr.t.toFixed(3));
    if (!c || !fr.mouth) continue;
    const raw = Buffer.from(c.rgb, "base64");
    const rgba = new Uint8ClampedArray(c.w * c.h * 4);
    for (let i = 0; i < c.w * c.h; i++) {
      rgba[i * 4] = raw[i * 3];
      rgba[i * 4 + 1] = raw[i * 3 + 1];
      rgba[i * 4 + 2] = raw[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
    fr.mouth = analyzeMouth(rgba, c.w, c.h, c.poly, fr.mouth.px);
  }
  writeFileSync(fp, JSON.stringify(doc));
  n++;
}
console.log(`пересчитано клипов: ${n}`);
