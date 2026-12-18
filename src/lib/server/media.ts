import "server-only";
import { del, list, put } from "@vercel/blob";
import { env } from "./env";

export const SESSION_PREFIX = "sessions/";

/** Сохраняет медиа: в Vercel Blob (живёт ≤ 24–48 ч + ночная чистка) или data URL для локальной разработки. */
export async function saveMedia(path: string, data: Buffer, contentType: string): Promise<string> {
  if (!env.blobToken) return `data:${contentType};base64,${data.toString("base64")}`;
  const res = await put(`${SESSION_PREFIX}${path}`, data, {
    access: "public",
    contentType,
    addRandomSuffix: true,
    ttlDays: 1,
  });
  return res.url;
}

/** Удаляет файлы сессий старше maxAgeMs (ТЗ §7: медиа ≤ 24 ч). */
export async function sweepMedia(maxAgeMs: number): Promise<number> {
  if (!env.blobToken) return 0;
  let cursor: string | undefined;
  let removed = 0;
  do {
    const page = await list({ prefix: SESSION_PREFIX, cursor, limit: 1000 });
    const old = page.blobs.filter((b) => Date.now() - new Date(b.uploadedAt).getTime() > maxAgeMs).map((b) => b.url);
    if (old.length) {
      await del(old);
      removed += old.length;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return removed;
}

export function pcm16ToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Линейный ресэмплинг PCM16 mono — достаточно для распознавания речи. */
export function resamplePcm16(pcm: Buffer, from: number, to: number): Buffer {
  const n = Math.floor(pcm.length / 2);
  const outLen = Math.floor((n * to) / from);
  const out = Buffer.alloc(outLen * 2);
  for (let i = 0; i < outLen; i++) {
    const x = (i * from) / to;
    const i0 = Math.floor(x);
    const i1 = Math.min(n - 1, i0 + 1);
    const t = x - i0;
    const v = pcm.readInt16LE(i0 * 2) * (1 - t) + pcm.readInt16LE(i1 * 2) * t;
    out.writeInt16LE(Math.round(v), i * 2);
  }
  return out;
}

/** Достаёт PCM16 из WAV с простым заголовком (как собирает браузер). */
export function wavToPcm16(wav: Buffer): { pcm: Buffer; sampleRate: number } {
  const sampleRate = wav.readUInt32LE(24);
  let o = 12;
  while (o + 8 <= wav.length) {
    const id = wav.toString("ascii", o, o + 4);
    const size = wav.readUInt32LE(o + 4);
    if (id === "data") return { pcm: wav.subarray(o + 8, o + 8 + size), sampleRate };
    o += 8 + size;
  }
  return { pcm: wav.subarray(44), sampleRate };
}

export const MAX_WAV_BYTES = 3_500_000;
