import { cardFromInput, createChallenge } from "@/lib/server/challenges";
import { jsonError, readJson } from "@/lib/server/http";
import { allowRequest, clientIp } from "@/lib/server/sessions";

// POST /api/challenge — карточка автора → короткая ссылка /c/<id> и ключ автора (ТЗ §5.7 S-3).
// Видео и кадры с лицом не принимаем: на сервере только имя, балл, фраза, сложный звук, Accent DNA и тип.
export async function POST(req: Request) {
  const card = cardFromInput(await readJson(req));
  if (!card) return jsonError(400, "bad input");
  if (!(await allowRequest(clientIp(req), "challenge", 20))) return jsonError(429, "rate-limited");
  const { id, ownerToken } = await createChallenge(card);
  return Response.json({ id, url: `/c/${id}`, ...(ownerToken ? { ownerToken } : {}) });
}
