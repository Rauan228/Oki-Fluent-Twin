import { isPhraseId, PHRASES } from "@/lib/phrases";
import { AzureError } from "@/lib/server/azure";
import { env } from "@/lib/server/env";
import { fileBuffer, jsonError } from "@/lib/server/http";
import { MAX_WAV_BYTES } from "@/lib/server/media";
import { mockAssessment } from "@/lib/server/mock";
import { NoSpeechError } from "@/lib/server/openai";
import { assess } from "@/lib/server/pronunciation";
import { allowDaily, allowRequest, clientIp } from "@/lib/server/sessions";

export const maxDuration = 60;

// POST /api/assess — WAV 16 кГц + phraseId → оценки слов и фонем с таймкодами (ТЗ §8.3).
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError(400, "multipart form required");
  const phraseId = form.get("phraseId");
  if (!isPhraseId(phraseId)) return jsonError(400, "unknown phrase");
  const wav = await fileBuffer(form, "wav", MAX_WAV_BYTES);
  if (!wav) return jsonError(400, "wav required (≤ 3.5 MB)");
  const duration = Number(form.get("duration")) || (wav.length - 44) / 32000;
  if (duration > 30) return jsonError(400, "recording too long");

  const mock = () => Response.json(mockAssessment(phraseId, duration, String(wav.length)));
  if (!(await allowRequest(clientIp(req), "assess", env.twinPerHour * 5))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("assess", env.dailyAssess))) return mock();
  try {
    const result = await assess(wav, PHRASES[phraseId].text, duration);
    return result ? Response.json(result) : mock();
  } catch (e) {
    console.error("assess", e);
    const noSpeech = e instanceof NoSpeechError || (e instanceof AzureError && /NoMatch|InitialSilence/.test(e.message));
    // «Нет речи» — ответ про запись, а не сбой: 422, чтобы 5xx в мониторинге значили поломку.
    return noSpeech ? jsonError(422, "no-speech") : jsonError(502, "assess-failed");
  }
}
