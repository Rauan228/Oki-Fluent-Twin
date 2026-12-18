import { isPhraseId, PHRASES } from "@/lib/phrases";
import { env, integrations } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { allowDaily, allowRequest, clientIp, isSessionId } from "@/lib/server/sessions";
import { verifyVoiceRef } from "@/lib/server/token";
import { renderTwinExtra } from "@/lib/server/twin";
import type { TwinLang } from "@/lib/types";

export const maxDuration = 120;

const LANGS: Exclude<TwinLang, "en">[] = ["es", "tr", "ru"];

// POST /api/twin/lang — та же фраза голосом двойника на ES/TR/RU (ТЗ §5.5 T-7).
// Фразы фиксированы, поэтому переводы готовые, без LLM.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { sessionId?: string; phraseId?: string; lang?: string; ref?: string } | null;
  const lang = body?.lang as Exclude<TwinLang, "en">;
  if (!body || !isSessionId(body.sessionId) || !isPhraseId(body.phraseId) || !LANGS.includes(lang)) {
    return jsonError(400, "bad input");
  }
  const text = PHRASES[body.phraseId].translations[lang];
  const ref = verifyVoiceRef(body.ref);
  if (!integrations().twin || !ref) return Response.json({ mock: true, text });
  if (!(await allowRequest(clientIp(req), "twin-extra", env.twinPerHour * 4))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("twin-extra", env.dailyTwins * 4))) return Response.json({ mock: true, text });
  try {
    const twin = await renderTwinExtra(body.sessionId, ref.u, text, lang, `twin-${lang}`);
    return Response.json({ ...twin, text });
  } catch (e) {
    console.error("twin lang", e);
    return jsonError(502, "twin-failed");
  }
}
