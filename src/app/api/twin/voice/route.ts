import { isPhraseId, PHRASES } from "@/lib/phrases";
import { env, integrations } from "@/lib/server/env";
import { fileBuffer, jsonError } from "@/lib/server/http";
import { MAX_WAV_BYTES } from "@/lib/server/media";
import { allowDaily, allowRequest, clientIp, isSessionId } from "@/lib/server/sessions";
import { renderTwin } from "@/lib/server/twin";

export const maxDuration = 120;

// POST /api/twin/voice — живая запись → клон → голос двойника с эталонным произношением (ТЗ §5.5 T-1…T-3).
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError(400, "multipart form required");
  const phraseId = form.get("phraseId");
  const sessionId = form.get("sessionId");
  if (!isPhraseId(phraseId) || !isSessionId(sessionId)) return jsonError(400, "bad input");
  if (form.get("consent") !== "1") return jsonError(400, "consent required");
  const sample = await fileBuffer(form, "wav", MAX_WAV_BYTES);
  if (!sample) return jsonError(400, "wav required");

  if (!integrations().twin) return Response.json({ mock: true });
  if (!(await allowRequest(clientIp(req), "twin", env.twinPerHour))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("twin", env.dailyTwins))) return jsonError(429, "daily-limit");
  try {
    return Response.json(await renderTwin(sessionId, sample, PHRASES[phraseId].text));
  } catch (e) {
    console.error("twin voice", e);
    return jsonError(502, "twin-failed");
  }
}
