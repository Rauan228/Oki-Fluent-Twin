import { randomBytes } from "node:crypto";
import { isPhraseId } from "@/lib/phrases";
import { jsonError } from "@/lib/server/http";
import { clientIp, allowRequest } from "@/lib/server/sessions";
import { saveChallenge } from "@/lib/server/challenges";
import { isTypeCode } from "@/lib/speakingTypes";
import type { AccentDna, Challenge } from "@/lib/types";

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function shortId(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

// POST /api/challenge — карточка автора → короткая ссылка /c/<id> (ТЗ §5.7 S-3).
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Partial<Challenge> | null;
  const name = String(b?.name ?? "").trim().slice(0, 24);
  if (!b || !name || !isPhraseId(b.phraseId)) return jsonError(400, "bad input");
  if (!(await allowRequest(clientIp(req), "challenge", 30))) return jsonError(429, "rate-limited");
  // Превью — маленький JPEG data URL (~30 КБ), чтобы не зависеть от Blob.
  const preview = typeof b.preview === "string" && b.preview.startsWith("data:image/jpeg") && b.preview.length < 120_000 ? b.preview : undefined;
  const dna = b.accentDna as AccentDna | undefined;
  const challenge: Challenge = {
    id: shortId(),
    name,
    score: Math.max(0, Math.min(100, Math.round(Number(b.score) || 0))),
    phraseId: b.phraseId,
    hardPhoneme: String(b.hardPhoneme ?? "").slice(0, 4),
    accentDna: dna?.regions ? { regions: dna.regions.slice(0, 3), enemy: String(dna.enemy).slice(0, 8), joke: String(dna.joke).slice(0, 60) } : undefined,
    preview,
    speakingType: isTypeCode(b.speakingType) ? b.speakingType : undefined,
    createdAt: Date.now(),
  };
  const id = await saveChallenge(challenge);
  return Response.json({ id, url: `/c/${id}` });
}
