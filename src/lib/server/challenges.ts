import "server-only";
import { isPhraseId } from "../phrases";
import { isTypeCode } from "../speakingTypes";
import type { Challenge, PhraseId } from "../types";
import { integrations } from "./env";
import { store, TTL } from "./store";
import { sign, verify } from "./token";

// Челлендж: с KV — короткий id в хранилище; без KV — сама карточка в подписанной ссылке,
// чтобы ссылка другу работала на любом инстансе сервера.

interface Packed {
  n: string;
  s: number;
  p: PhraseId;
  h: string;
  r?: [string, number][];
  e?: string;
  j?: string;
  /** Speaking Type автора. Старые ссылки без поля открываются как раньше. */
  y?: string;
  t: number;
}

export async function saveChallenge(c: Challenge): Promise<string> {
  if (integrations().kv) {
    await store().set(`challenge:${c.id}`, c, TTL.challenge);
    return c.id;
  }
  const packed: Packed = {
    n: c.name,
    s: c.score,
    p: c.phraseId,
    h: c.hardPhoneme,
    r: c.accentDna?.regions.map((r) => [r.name, r.pct]),
    e: c.accentDna?.enemy,
    j: c.accentDna?.joke,
    y: c.speakingType,
    t: c.createdAt,
  };
  return sign(packed).replace(".", "~");
}

export async function getChallenge(id: string): Promise<Challenge | null> {
  if (/^[a-zA-Z0-9]{6,16}$/.test(id)) {
    const c = await store().get<Challenge>(`challenge:${id}`);
    if (c && !isTypeCode(c.speakingType)) delete c.speakingType;
    return c;
  }
  const p = verify<Packed>(decodeURIComponent(id).replace("~", "."));
  if (!p || !isPhraseId(p.p) || Date.now() - p.t > TTL.challenge * 1000) return null;
  return {
    id,
    name: String(p.n).slice(0, 24),
    score: Number(p.s) || 0,
    phraseId: p.p,
    hardPhoneme: String(p.h ?? "").slice(0, 4),
    accentDna: p.r ? { regions: p.r.map(([name, pct]) => ({ name, pct })), enemy: p.e ?? "", joke: p.j ?? "" } : undefined,
    speakingType: isTypeCode(p.y) ? p.y : undefined,
    createdAt: p.t,
  };
}

// Фронт на Vercel без секретов: челлендж подписан на API-сервере, поэтому спрашиваем его там.
export async function loadChallenge(id: string): Promise<Challenge | null> {
  const api = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!api) return getChallenge(id);
  const res = await fetch(`${api}/api/challenge/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
  return res?.ok ? ((await res.json()) as Challenge) : null;
}
