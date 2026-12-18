import { env, integrations } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { allowDaily, allowRequest, clientIp, isSessionId } from "@/lib/server/sessions";
import { verifyVoiceRef } from "@/lib/server/token";
import { renderTwinExtra } from "@/lib/server/twin";

export const maxDuration = 120;

// POST /api/twin/word — одно слово из главной ошибки голосом двойника для тренировки (ТЗ §5.6 C-4).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { sessionId?: string; word?: string; ref?: string } | null;
  const word = String(body?.word ?? "").replace(/[^A-Za-z' -]/g, "").trim();
  if (!body || !isSessionId(body.sessionId) || !word || word.length > 24) return jsonError(400, "bad input");
  const ref = verifyVoiceRef(body.ref);
  if (!integrations().twin || !ref) return Response.json({ mock: true, text: word });
  if (!(await allowRequest(clientIp(req), "twin-extra", env.twinPerHour * 4))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("twin-extra", env.dailyTwins * 4))) return Response.json({ mock: true, text: word });
  try {
    const name = `word-${word.toLowerCase().replace(/[^a-z]/g, "")}`;
    return Response.json(await renderTwinExtra(body.sessionId, ref.u, `${word}.`, "en", name));
  } catch (e) {
    console.error("twin word", e);
    return jsonError(502, "twin-failed");
  }
}
