"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LOCAL_KEY } from "../challengeLocal";
import { isShortId } from "../shortId";
import type { AccentDna, Challenge, ChallengeResult, PhraseId } from "../types";
import { SPEAKING_TYPE_ON } from "../speakingTypes";
import { getLang } from "./lang";
import { apiUrl } from "./pipeline";
import { flow } from "./store";
import { track } from "./track";

// Вызовы в браузере. Аккаунтов нет, поэтому «кто я в этом вызове» помнит localStorage:
//   own    — вызовы, которые я создал: ключ автора (по нему сервер отдаёт ленту друзей);
//   played — вызовы, которые я принял: мой результат и ключ, чтобы уточнять его, а не плодить новые.
// Ничего, кроме имени и результата, здесь нет. Ключ «oki.ch» читает и скрипт ROLE_BOOT на /c/[id].


export interface OwnChallenge {
  /** Ключ автора; нет — вызов без базы (подписанная ссылка), ленты друзей у него нет. */
  token?: string;
  /** Сессия, в которой создан: экран шеринга той же сессии сразу показывает «Мой вызов». */
  session: string;
  name: string;
  /** Балл автора — с ним сравниваем друзей в ленте. */
  score: number;
  /** Вызов, из которого родился этот («Бросить свой вызов» после чужого). */
  from?: string;
  at: number;
}

export interface PlayedChallenge {
  resultId?: string;
  token?: string;
  name: string;
  score: number;
  hardPhoneme: string;
  speakingType?: string;
  demo?: boolean;
  phraseId: PhraseId;
  at: number;
  /** Сервер принял результат (автор его увидит). */
  sent?: boolean;
}

export interface LocalChallenges {
  own: Record<string, OwnChallenge>;
  played: Record<string, PlayedChallenge>;
  /** Последнее введённое имя — подставляем в следующий раз. */
  name?: string;
}

const EMPTY: LocalChallenges = { own: {}, played: {} };
let raw: string | null = null;
let cached: LocalChallenges = EMPTY;
const listeners = new Set<() => void>();

function read(): LocalChallenges {
  let next: string | null = null;
  try {
    next = localStorage.getItem(LOCAL_KEY);
  } catch {
    /* хранилище недоступно — работаем в памяти */
    return cached;
  }
  if (next === raw) return cached;
  raw = next;
  try {
    const v = next ? (JSON.parse(next) as Partial<LocalChallenges>) : {};
    cached = { own: v.own ?? {}, played: v.played ?? {}, name: v.name };
  } catch {
    cached = EMPTY;
  }
  return cached;
}

function write(patch: (s: LocalChallenges) => LocalChallenges) {
  cached = patch(read());
  raw = JSON.stringify(cached);
  try {
    localStorage.setItem(LOCAL_KEY, raw);
  } catch {
    /* приватный режим: остаётся в памяти вкладки */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  // Другая вкладка создала вызов или прошла его.
  const onStorage = (e: StorageEvent) => e.key === LOCAL_KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function localChallenges(): LocalChallenges {
  return typeof window === "undefined" ? EMPTY : read();
}

/** Состояние из localStorage. На сервере и при гидратации — пустое, сразу после — настоящее. */
export function useLocalChallenges(): LocalChallenges {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function rememberName(name: string) {
  const n = name.trim().slice(0, 24);
  if (n && n !== read().name) write((s) => ({ ...s, name: n }));
}

export function challengeLink(id: string) {
  // ?lang= — подсказка языка автора; сохранённый выбор друга важнее (LANG_BOOT).
  return `${window.location.origin}/c/${id}?lang=${getLang()}`;
}

export interface ChallengeCardInput {
  score: number;
  phraseId: PhraseId;
  hardPhoneme: string;
  accentDna?: AccentDna;
  speakingType?: string;
  demo?: boolean;
}

/** Карточка из текущей сессии (экран шеринга). */
export function cardFromFlow(): ChallengeCardInput {
  const s = flow.get();
  return {
    score: s.assess.data?.overall.pron ?? 0,
    phraseId: s.phraseId,
    hardPhoneme: s.findings[0]?.phoneme ?? "",
    accentDna: s.dna.data,
    speakingType: SPEAKING_TYPE_ON ? s.speakingType?.code : undefined,
    demo: s.mode === "demo",
  };
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(apiUrl(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw Object.assign(new Error(data?.error ?? `HTTP ${res.status}`), { status: res.status });
  return data;
}

export async function createChallenge(name: string, card: ChallengeCardInput, from?: string): Promise<{ id: string; url: string }> {
  const { id, ownerToken } = await postJson<{ id: string; ownerToken?: string }>("/api/challenge", { name, ...card });
  const session = flow.get().sessionId;
  write((s) => ({ ...s, name, own: { ...s.own, [id]: { token: ownerToken, session, name, score: card.score, from, at: Date.now() } } }));
  track("challenge_created", { inviterCode: card.speakingType, stored: Boolean(ownerToken), demo: card.demo });
  return { id, url: challengeLink(id) };
}

/**
 * Вызов, созданный в этой сессии (или в ответ на вызов from), — чтобы «назад», перезагрузка и повторный заход
 * показывали его, а не форму заново.
 */
export function ownChallengeOfSession(local: LocalChallenges, session: string, from?: string): string | undefined {
  return Object.entries(local.own)
    .filter(([, c]) => c.session === session || (from && c.from === from))
    .sort((a, b) => b[1].at - a[1].at)[0]?.[0];
}

/**
 * Пример (демо) на живом вызове: результат кота не отправляем автору и не запоминаем как пройденный —
 * друг ещё может пройти по-настоящему.
 */
export function isDemoOnLive(challenge: Challenge | undefined, mode: "live" | "demo") {
  return Boolean(challenge && mode === "demo" && !challenge.demo);
}

let sending: Promise<void> | null = null;

/**
 * Результат друга из текущей сессии: запоминаем у себя и отправляем автору. Повторный вызов уточняет тот же
 * результат (тип открылся позже, имя поменяли), если что-то изменилось.
 */
export async function recordChallengeResult(): Promise<void> {
  if (sending) await sending.catch(() => undefined);
  const s = flow.get();
  const c = s.challenge;
  const a = s.assess.data;
  if (!c || !a || isDemoOnLive(c, s.mode)) return;
  const prev = read().played[c.id];
  const mine = {
    name: read().name ?? prev?.name ?? "",
    score: a.overall.pron,
    hardPhoneme: s.findings[0]?.phoneme ?? "",
    speakingType: SPEAKING_TYPE_ON ? s.speakingType?.code : undefined,
    demo: s.mode === "demo",
  };
  const same =
    prev &&
    prev.sent &&
    prev.name === mine.name &&
    prev.score === mine.score &&
    prev.hardPhoneme === mine.hardPhoneme &&
    prev.speakingType === mine.speakingType &&
    Boolean(prev.demo) === mine.demo;
  if (same) return;
  const entry: PlayedChallenge = { ...prev, ...mine, phraseId: c.phraseId, at: prev?.at ?? Date.now(), sent: false };
  write((st) => ({ ...st, played: { ...st.played, [c.id]: entry } }));
  // Длинная подписанная ссылка (без базы): результат остаётся только у друга.
  if (!isShortId(c.id)) return;
  sending = (async () => {
    try {
      const r = await postJson<{ id: string; token: string }>(`/api/challenge/${c.id}/results`, { ...mine, resultId: prev?.resultId, token: prev?.token });
      write((st) => ({ ...st, played: { ...st.played, [c.id]: { ...st.played[c.id], resultId: r.id, token: r.token, sent: true } } }));
      if (!prev?.resultId) track("challenge_completed", { inviterCode: c.speakingType, myCode: mine.speakingType });
    } catch (e) {
      console.warn("challenge result", e);
    }
  })();
  await sending;
}

export type FeedState = { status: "loading" | "ok" | "error" | "forbidden"; results: ChallengeResult[]; updatedAt?: number };

const POLL_MS = 15_000;

/** Лента «Кто принял вызов»: опрос раз в 15 с, пока вкладка видна, и сразу при возвращении на вкладку. */
export function useOwnerFeed(id: string, token: string | undefined): FeedState & { refresh: () => void } {
  const [state, setState] = useState<FeedState>({ status: "loading", results: [] });
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const { results } = await postJson<{ results: ChallengeResult[] }>(`/api/challenge/${id}/owner`, { ownerToken: token });
      setState({ status: "ok", results, updatedAt: Date.now() });
    } catch (e) {
      const status = (e as { status?: number }).status;
      setState((s) => ({ ...s, status: status === 403 || status === 404 ? "forbidden" : s.status === "ok" ? "ok" : "error" }));
    }
  }, [id, token]);

  useEffect(() => {
    if (!token) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      void load();
      timer = setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    };
    const onVisible = () => document.visibilityState === "visible" && start();
    start();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [load, token]);

  return { ...state, refresh: () => void load() };
}
