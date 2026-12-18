import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

// Подписанные токены вместо хранилища: сервер без KV не теряет данные между инстансами,
// а клиент не может подменить содержимое.

function secret(): string {
  if (env.sessionSecret) return env.sessionSecret;
  // Без SESSION_SECRET — стабильный производный секрет: одинаковый на всех инстансах, сам ключ не раскрывает.
  return createHash("sha256").update(`oki-twin:${env.wavespeedKey ?? env.openaiKey ?? "dev"}`).digest("hex");
}

function mac(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("base64url").slice(0, 22);
}

export function sign(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(body)}`;
}

export function verify<T>(token: unknown): T | null {
  if (typeof token !== "string" || token.length > 4000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(mac(body));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

/** Образец голоса: URL у провайдера живёт до 7 дней, токен — сутки. */
export interface VoiceRef {
  u: string;
  exp: number;
}

export function signVoiceRef(url: string): string {
  return sign({ u: url, exp: Date.now() + 24 * 3600 * 1000 } satisfies VoiceRef);
}

export function verifyVoiceRef(token: unknown): VoiceRef | null {
  const v = verify<VoiceRef>(token);
  return v && typeof v.u === "string" && v.exp > Date.now() ? v : null;
}
