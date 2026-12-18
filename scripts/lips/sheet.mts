// Стенд губ: лист вырезок рта для глазной проверки разметки и порогов классов пикселей.
//   npx tsx scripts/lips/sheet.mts <id> <от, с> <до, с> [out.png]
// Каждый кадр: сверху вырезка с контурами губ, снизу классы (синий — полость, белый — зубы, розовый — язык).

import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { analyzeMouth } from "../../src/lib/lipFeatures";

const DATA = process.env.LIPDATA ?? join(homedir(), "oki-lipdata");
const [id, from, to, outArg] = process.argv.slice(2);
const crops = JSON.parse(readFileSync(join(DATA, "crops", `${id}.json`), "utf8")) as { t: number; w: number; h: number; poly: number[]; rgb: string }[];
const meta = JSON.parse(readFileSync(join(DATA, "frames", `${id}.json`), "utf8")) as { frames: { t: number; mouth?: { px: number } }[] };
const pick = crops.filter((c) => c.t >= +from - 1e-6 && c.t <= +to + 1e-6).slice(0, 40);
const S = 4;
const W = 64 * S,
  H = 64 * S * 2 + 10;
const cols = Math.min(8, pick.length);
const rows = Math.ceil(pick.length / cols);
const img = new Uint8Array(cols * W * rows * H * 3).fill(30);
const IW = cols * W;
const COLORS: Record<number, [number, number, number]> = { 3: [40, 60, 220], 4: [255, 255, 255], 5: [255, 80, 170], 6: [120, 120, 120] };
pick.forEach((c, k) => {
  const ox = (k % cols) * W,
    oy = Math.floor(k / cols) * H;
  const raw = Buffer.from(c.rgb, "base64");
  const rgba = new Uint8ClampedArray(c.w * c.h * 4);
  for (let i = 0; i < c.w * c.h; i++) {
    rgba[i * 4] = raw[i * 3];
    rgba[i * 4 + 1] = raw[i * 3 + 1];
    rgba[i * 4 + 2] = raw[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }
  const mask = new Uint8Array(c.w * c.h);
  const px = meta.frames.find((f) => Math.abs(f.t - c.t) < 1e-3)?.mouth?.px ?? 50;
  analyzeMouth(rgba, c.w, c.h, c.poly, px, mask);
  for (let y = 0; y < c.h * S; y++)
    for (let x = 0; x < c.w * S; x++) {
      const i = Math.floor(y / S) * c.w + Math.floor(x / S);
      const o = ((oy + y) * IW + ox + x) * 3;
      img[o] = raw[i * 3];
      img[o + 1] = raw[i * 3 + 1];
      img[o + 2] = raw[i * 3 + 2];
      const col = COLORS[mask[i]] ?? [raw[i * 3] * 0.4, raw[i * 3 + 1] * 0.4, raw[i * 3 + 2] * 0.4];
      const o2 = ((oy + 64 * S + y) * IW + ox + x) * 3;
      img[o2] = col[0];
      img[o2 + 1] = col[1];
      img[o2 + 2] = col[2];
    }
  // Точки контура.
  for (let p = 0; p < 40; p++) {
    const x = Math.round(c.poly[p * 2] * S),
      y = Math.round(c.poly[p * 2 + 1] * S);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx,
          yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= c.w * S || yy >= c.h * S) continue;
        const o = ((oy + yy) * IW + ox + xx) * 3;
        img[o] = p < 20 ? 0 : 255;
        img[o + 1] = 255;
        img[o + 2] = 0;
      }
  }
  // Метка времени — полоса под кадром: длина ∝ номеру кадра в листе.
  for (let x = 0; x < Math.min(W, 6 + k * 6); x++) for (let y = 0; y < 4; y++) {
    const o = ((oy + 2 * 64 * S + 3 + y) * IW + ox + x) * 3;
    img[o] = 255;
    img[o + 1] = 200;
    img[o + 2] = 0;
  }
});

function png(w: number, h: number, rgb: Uint8Array) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rawRows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(rawRows, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rawRows)), chunk("IEND", Buffer.alloc(0))]);
}
const out = outArg ?? join(DATA, "insp", `${id}_${from}-${to}.png`);
writeFileSync(out, png(IW, rows * H, img));
console.log(out, pick.map((c) => c.t).join(" "));
