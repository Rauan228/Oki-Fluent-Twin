import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type BetterSqlite3 from "better-sqlite3";
import type { Challenge, ChallengeResult } from "../types";
import { newShortId, RESULT_ID_LEN } from "./shortId";

// Хранилище вызовов и результатов друзей. Интерфейс — чтобы позже заменить SQLite на Postgres, не трогая маршруты.
// SQLite-файл живёт вне папок релизов (OKI_DB_PATH): деплой переключает релиз, база остаётся.

export const CHALLENGE_TTL_MS = 30 * 24 * 3600 * 1000;
/** Больше результатов на один вызов не принимаем: защита от накрутки и разрастания базы. */
export const MAX_RESULTS = 50;

export interface ResultInput {
  name: string;
  score: number;
  hardPhoneme: string;
  speakingType?: string;
  demo: boolean;
}

export type SaveResult = { id: string } | "missing" | "full" | "forbidden";

export interface ChallengeStore {
  /** Сохраняет карточку, возвращает новый короткий id. */
  create(card: Omit<Challenge, "id">, ownerHash: string): Promise<string>;
  get(id: string): Promise<Challenge | null>;
  /** Хэш ключа автора (сам ключ не храним). null — вызова нет или истёк. */
  ownerHash(id: string): Promise<string | null>;
  /** Новый результат или правка своего (resultId + тот же хэш ключа друга). */
  saveResult(challengeId: string, r: ResultInput, tokenHash: string, resultId?: string): Promise<SaveResult>;
  listResults(challengeId: string): Promise<ChallengeResult[]>;
  /** Удаляет истёкшие вызовы вместе с результатами. Возвращает, сколько вызовов удалено. */
  sweep(): Promise<number>;
}

interface ChallengeRow {
  id: string;
  owner_hash: string;
  card: string;
  created_at: number;
  expires_at: number;
}

interface ResultRow {
  id: string;
  token_hash: string;
  name: string;
  score: number;
  hard: string;
  type: string | null;
  demo: number;
  created_at: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  card TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS challenges_expires ON challenges(expires_at);
CREATE TABLE IF NOT EXISTS challenge_results (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  hard TEXT NOT NULL,
  type TEXT,
  demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS challenge_results_by_challenge ON challenge_results(challenge_id, created_at);
`;

export class SqliteChallengeStore implements ChallengeStore {
  private lastSweep = 0;

  constructor(
    private db: BetterSqlite3.Database,
    private now: () => number = Date.now,
  ) {
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 3000");
    if (db.name !== ":memory:") db.pragma("journal_mode = WAL");
    db.exec(SCHEMA);
  }

  /** Раз в час — заодно с записью: отдельный планировщик не нужен. */
  private maybeSweep() {
    if (this.now() - this.lastSweep > 3600_000) void this.sweep();
  }

  private alive(id: string): ChallengeRow | undefined {
    return this.db.prepare("SELECT * FROM challenges WHERE id = ? AND expires_at > ?").get(id, this.now()) as ChallengeRow | undefined;
  }

  async create(card: Omit<Challenge, "id">, ownerHash: string) {
    this.maybeSweep();
    const insert = this.db.prepare("INSERT OR IGNORE INTO challenges (id, owner_hash, card, created_at, expires_at) VALUES (?, ?, ?, ?, ?)");
    const at = this.now();
    // 55^7 ≈ 1,5·10¹² — совпадение почти невозможно, но проверяем.
    for (let i = 0; i < 5; i++) {
      const id = newShortId();
      if (insert.run(id, ownerHash, JSON.stringify(card), at, at + CHALLENGE_TTL_MS).changes) return id;
    }
    throw new Error("short id collision");
  }

  async get(id: string) {
    const row = this.alive(id);
    if (!row) return null;
    return { ...(JSON.parse(row.card) as Omit<Challenge, "id">), id };
  }

  async ownerHash(id: string) {
    return this.alive(id)?.owner_hash ?? null;
  }

  async saveResult(challengeId: string, r: ResultInput, tokenHash: string, resultId?: string): Promise<SaveResult> {
    this.maybeSweep();
    if (!this.alive(challengeId)) return "missing";
    const at = this.now();
    return this.db.transaction((): SaveResult => {
      if (resultId) {
        const own = this.db.prepare("SELECT token_hash FROM challenge_results WHERE id = ? AND challenge_id = ?").get(resultId, challengeId) as
          | { token_hash: string }
          | undefined;
        if (own) {
          if (own.token_hash !== tokenHash) return "forbidden";
          this.db
            .prepare("UPDATE challenge_results SET name = ?, score = ?, hard = ?, type = ?, demo = ?, updated_at = ? WHERE id = ?")
            .run(r.name, r.score, r.hardPhoneme, r.speakingType ?? null, r.demo ? 1 : 0, at, resultId);
          return { id: resultId };
        }
      }
      const { n } = this.db.prepare("SELECT COUNT(*) AS n FROM challenge_results WHERE challenge_id = ?").get(challengeId) as { n: number };
      if (n >= MAX_RESULTS) return "full";
      const id = newShortId(RESULT_ID_LEN);
      this.db
        .prepare(
          "INSERT INTO challenge_results (id, challenge_id, token_hash, name, score, hard, type, demo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(id, challengeId, tokenHash, r.name, r.score, r.hardPhoneme, r.speakingType ?? null, r.demo ? 1 : 0, at, at);
      return { id };
    })();
  }

  async listResults(challengeId: string) {
    const rows = this.db
      .prepare("SELECT * FROM challenge_results WHERE challenge_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(challengeId, MAX_RESULTS) as ResultRow[];
    return rows.map(
      (r): ChallengeResult => ({
        id: r.id,
        name: r.name,
        score: r.score,
        hardPhoneme: r.hard,
        ...(r.type ? { speakingType: r.type } : {}),
        ...(r.demo ? { demo: true } : {}),
        createdAt: r.created_at,
      }),
    );
  }

  async sweep() {
    this.lastSweep = this.now();
    return this.db.prepare("DELETE FROM challenges WHERE expires_at <= ?").run(this.now()).changes;
  }
}

/**
 * Путь к базе: OKI_DB_PATH; «off» — без базы (вызов целиком в подписанной ссылке).
 * Без переменной: ./data/oki.db, но не на фронте (Vercel или сборка с NEXT_PUBLIC_API_URL) — там данные в API.
 */
export function dbPath(): string | null {
  const p = process.env.OKI_DB_PATH?.trim();
  if (p === "off") return null;
  if (p) return p;
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_API_URL) return null;
  return "./data/oki.db";
}

export async function openSqliteStore(path: string, now?: () => number): Promise<SqliteChallengeStore> {
  const { default: Database } = await import("better-sqlite3");
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  return new SqliteChallengeStore(new Database(path), now);
}

const g = globalThis as unknown as { __okiChallengeStore?: Promise<ChallengeStore | null> };

/** Хранилище процесса или null: базы нет (фронт, OKI_DB_PATH=off) или она не открылась — тогда работают подписанные ссылки. */
export function challengeStore(): Promise<ChallengeStore | null> {
  g.__okiChallengeStore ??= (async () => {
    const path = dbPath();
    if (!path) return null;
    try {
      const s = await openSqliteStore(path);
      await s.sweep();
      return s;
    } catch (e) {
      console.error("[challenges] база не открылась, вызовы — подписанными ссылками:", e);
      return null;
    }
  })();
  return g.__okiChallengeStore;
}

/** Для тестов: подменить хранилище процесса (null — режим без базы). */
export function setChallengeStore(s: ChallengeStore | null) {
  g.__okiChallengeStore = Promise.resolve(s);
}
