import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isPhraseId } from "../phrases";
import { isTypeCode } from "../speakingTypes";
import type { AccentDna, Challenge, ChallengeResult, PhraseId } from "../types";
import { CHALLENGE_TTL_MS, challengeStore, type SaveResult } from "./challengeStore";
import { isResultId, isShortId } from "./shortId";
import { sign, verify } from "./token";

// Вызов другу (ТЗ §5.7 S-3, S-4). С базой (SQLite на API-сервере) — короткая ссылка /c/Ab3dEf7, результаты друзей
// и ключ автора для их просмотра. Без базы — вся карточка в подписанной ссылке, как раньше; старые длинные ссылки
// открываются всегда.

/** Карточка в подписанной ссылке (формат старых ссылок — не менять). */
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
  /** Вызов из примера. */
  d?: 1;
  t: number;
}

export const NAME_MAX = 24;

/**
 * Имя для чужих глаз: без управляющих и bidi-символов, без ссылок и длинных чисел (телефон) — кроме имени
 * ничего личного не храним. Разметку экранирует React, здесь — только содержимое.
 */
export function cleanName(v: unknown): string {
  let s = String(v ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}\p{Extended_Pictographic}‍️ .'’_-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/https?|www\.|\.(com|ru|kz|me|io|org|net)\b/i.test(s)) s = s.replace(/https?|www\.?|\.(com|ru|kz|me|io|org|net)\b/gi, "").trim();
  if ((s.match(/\p{N}/gu)?.length ?? 0) > 4) s = s.replace(/\p{N}/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(s).slice(0, NAME_MAX).join("").trim();
}

export function cleanScore(v: unknown): number {
  return Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
}

/** Сложный звук — символ IPA вроде «w», «θ», «ð», не больше 4 знаков. */
export function cleanPhoneme(v: unknown): string {
  const s = String(v ?? "").slice(0, 4);
  return /^[\p{L}ːˈ]{0,4}$/u.test(s) ? s : "";
}

function cleanDna(v: unknown): AccentDna | undefined {
  const d = v as AccentDna | undefined;
  if (!d || !Array.isArray(d.regions)) return undefined;
  const regions = d.regions
    .slice(0, 3)
    .map((r) => ({ name: String(r?.name ?? "").slice(0, 32), pct: cleanScore(r?.pct) }))
    .filter((r) => r.name);
  if (!regions.length) return undefined;
  return { regions, enemy: String(d.enemy ?? "").slice(0, 8), joke: String(d.joke ?? "").slice(0, 80), ...(d.lang ? { lang: d.lang } : {}) };
}

/** Карточка автора из тела запроса. null — нет имени или фразы. */
export function cardFromInput(b: Record<string, unknown> | null, now = Date.now()): Omit<Challenge, "id"> | null {
  const name = cleanName(b?.name);
  if (!b || !name || !isPhraseId(b.phraseId)) return null;
  return {
    name,
    score: cleanScore(b.score),
    phraseId: b.phraseId,
    hardPhoneme: cleanPhoneme(b.hardPhoneme),
    accentDna: cleanDna(b.accentDna),
    speakingType: isTypeCode(b.speakingType) ? b.speakingType : undefined,
    ...(b.demo === true ? { demo: true } : {}),
    createdAt: now,
  };
}

const hash = (token: string) => createHash("sha256").update(`oki-challenge:${token}`).digest("base64url");
const newToken = () => randomBytes(24).toString("base64url");

function sameHash(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function packSigned(c: Omit<Challenge, "id">): string {
  const packed: Packed = {
    n: c.name,
    s: c.score,
    p: c.phraseId,
    h: c.hardPhoneme,
    r: c.accentDna?.regions.map((r) => [r.name, r.pct]),
    e: c.accentDna?.enemy,
    j: c.accentDna?.joke,
    y: c.speakingType,
    ...(c.demo ? { d: 1 as const } : {}),
    t: c.createdAt,
  };
  return sign(packed).replace(".", "~");
}

/** Новый вызов. ownerToken — только с базой: по нему автор видит, кто принял вызов. */
export async function createChallenge(card: Omit<Challenge, "id">): Promise<{ id: string; ownerToken?: string }> {
  const store = await challengeStore();
  if (!store) return { id: packSigned(card) };
  const ownerToken = newToken();
  const id = await store.create(card, hash(ownerToken));
  return { id, ownerToken };
}

/** Есть ли у вызова хранилище результатов (короткая ссылка) — длинные подписанные ссылки результатов не собирают. */
export function isStoredId(id: string) {
  return isShortId(id);
}

export async function getChallenge(id: string): Promise<Challenge | null> {
  if (id.length > 600) return null;
  if (isShortId(id)) {
    const c = await (await challengeStore())?.get(id);
    if (!c) return null;
    if (!isTypeCode(c.speakingType)) delete c.speakingType;
    return c;
  }
  let raw = id;
  try {
    raw = decodeURIComponent(id);
  } catch {
    return null;
  }
  const p = verify<Packed>(raw.replace("~", "."));
  if (!p || !isPhraseId(p.p) || Date.now() - p.t > CHALLENGE_TTL_MS) return null;
  return {
    id,
    name: cleanName(p.n) || "?",
    score: cleanScore(p.s),
    phraseId: p.p,
    hardPhoneme: cleanPhoneme(p.h),
    accentDna: p.r ? { regions: p.r.map(([name, pct]) => ({ name, pct })), enemy: p.e ?? "", joke: p.j ?? "" } : undefined,
    speakingType: isTypeCode(p.y) ? p.y : undefined,
    ...(p.d ? { demo: true } : {}),
    createdAt: p.t,
  };
}

export interface ResultBody {
  name?: unknown;
  score?: unknown;
  hardPhoneme?: unknown;
  speakingType?: unknown;
  demo?: unknown;
  resultId?: unknown;
  token?: unknown;
}

/**
 * Результат друга. Новый — выдаём ключ результата, с ним друг потом уточняет тот же результат (тип открылся позже).
 * «demo» — пройдено на примере: такие результаты принимаем только у вызова из примера, чтобы не портить живые.
 */
export async function submitResult(
  challengeId: string,
  b: ResultBody,
): Promise<{ id: string; token: string } | "missing" | "full" | "forbidden" | "demo"> {
  if (!isShortId(challengeId)) return "missing";
  const store = await challengeStore();
  const challenge = store && (await store.get(challengeId));
  if (!store || !challenge) return "missing";
  const demo = b.demo === true;
  if (demo && !challenge.demo) return "demo";
  const token = typeof b.token === "string" && /^[\w-]{20,64}$/.test(b.token) ? b.token : newToken();
  const resultId = isResultId(b.resultId) ? b.resultId : undefined;
  const saved: SaveResult = await store.saveResult(
    challengeId,
    {
      name: cleanName(b.name),
      score: cleanScore(b.score),
      hardPhoneme: cleanPhoneme(b.hardPhoneme),
      speakingType: isTypeCode(b.speakingType) ? b.speakingType : undefined,
      demo,
    },
    hash(token),
    resultId,
  );
  return typeof saved === "string" ? saved : { id: saved.id, token };
}

/** Лента автора: только с его ключом. null — ключ чужой или вызова нет. */
export async function ownerResults(challengeId: string, ownerToken: unknown): Promise<ChallengeResult[] | null> {
  if (!isShortId(challengeId) || typeof ownerToken !== "string" || ownerToken.length > 64) return null;
  const store = await challengeStore();
  const expected = await store?.ownerHash(challengeId);
  if (!store || !expected || !sameHash(expected, hash(ownerToken))) return null;
  return store.listResults(challengeId);
}

// Фронт на Vercel без базы и секретов: вызов спрашиваем у API-сервера.
export async function loadChallenge(id: string): Promise<Challenge | null> {
  const api = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!api) return getChallenge(id);
  const res = await fetch(`${api}/api/challenge/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
  return res?.ok ? ((await res.json()) as Challenge) : null;
}
