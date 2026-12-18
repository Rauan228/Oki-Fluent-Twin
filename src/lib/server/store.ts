import "server-only";
import { Redis } from "@upstash/redis";
import { env } from "./env";

// KV: Upstash Redis на Vercel; без него — память процесса (только для локальной разработки).

interface Store {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  incr(key: string, ttlSeconds: number): Promise<number>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrangeBelow(key: string, maxScore: number): Promise<string[]>;
  zrem(key: string, member: string): Promise<void>;
}

class RedisStore implements Store {
  constructor(private r: Redis) {}
  async get<T>(key: string) {
    return (await this.r.get<T>(key)) ?? null;
  }
  async set(key: string, value: unknown, ttl: number) {
    await this.r.set(key, value, { ex: ttl });
  }
  async del(key: string) {
    await this.r.del(key);
  }
  async incr(key: string, ttl: number) {
    const n = await this.r.incr(key);
    if (n === 1) await this.r.expire(key, ttl);
    return n;
  }
  async zadd(key: string, score: number, member: string) {
    await this.r.zadd(key, { score, member });
  }
  async zrangeBelow(key: string, maxScore: number) {
    return this.r.zrange<string[]>(key, 0, maxScore, { byScore: true });
  }
  async zrem(key: string, member: string) {
    await this.r.zrem(key, member);
  }
}

class MemoryStore implements Store {
  private kv = new Map<string, { v: unknown; exp: number }>();
  private z = new Map<string, Map<string, number>>();
  private alive(key: string) {
    const e = this.kv.get(key);
    if (!e) return null;
    if (e.exp < Date.now()) {
      this.kv.delete(key);
      return null;
    }
    return e;
  }
  async get<T>(key: string) {
    return (this.alive(key)?.v as T) ?? null;
  }
  async set(key: string, v: unknown, ttl: number) {
    this.kv.set(key, { v, exp: Date.now() + ttl * 1000 });
  }
  async del(key: string) {
    this.kv.delete(key);
  }
  async incr(key: string, ttl: number) {
    const e = this.alive(key);
    const n = ((e?.v as number) ?? 0) + 1;
    this.kv.set(key, { v: n, exp: e?.exp ?? Date.now() + ttl * 1000 });
    return n;
  }
  async zadd(key: string, score: number, member: string) {
    if (!this.z.has(key)) this.z.set(key, new Map());
    this.z.get(key)!.set(member, score);
  }
  async zrangeBelow(key: string, max: number) {
    return [...(this.z.get(key) ?? new Map<string, number>())].filter(([, s]) => s <= max).map(([m]) => m);
  }
  async zrem(key: string, member: string) {
    this.z.get(key)?.delete(member);
  }
}

const g = globalThis as unknown as { __okiStore?: Store };

export function store(): Store {
  if (!g.__okiStore) {
    g.__okiStore =
      env.kvUrl && env.kvToken ? new RedisStore(new Redis({ url: env.kvUrl, token: env.kvToken })) : new MemoryStore();
  }
  return g.__okiStore;
}

export const TTL = { session: 24 * 3600, challenge: 30 * 24 * 3600, hour: 3600 };
