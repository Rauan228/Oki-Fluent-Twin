import "server-only";
import { store, TTL } from "./store";

export function isSessionId(v: unknown): v is string {
  return typeof v === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(v);
}

/** Простой лимит запусков на IP в час (ТЗ §7 «Стоимость»). */
export async function allowRequest(ip: string, bucket: string, perHour: number): Promise<boolean> {
  const hour = Math.floor(Date.now() / 3_600_000);
  const n = await store().incr(`rl:${bucket}:${ip}:${hour}`, TTL.hour);
  return n <= perHour;
}

/**
 * Дневной потолок платных вызовов на весь сервис. Без KV счётчик живёт в памяти инстанса —
 * это мягкая страховка; жёсткий потолок — баланс у провайдера.
 */
export async function allowDaily(bucket: string, perDay: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const n = await store().incr(`daily:${bucket}:${day}`, 26 * 3600);
  return n <= perDay;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
