import { env } from "@/lib/server/env";
import { fileBuffer, jsonError } from "@/lib/server/http";
import { mockAssessment } from "@/lib/server/mock";
import { NoSpeechError } from "@/lib/server/openai";
import { assess } from "@/lib/server/pronunciation";
import { allowDaily, allowRequest, clientIp } from "@/lib/server/sessions";

export const maxDuration = 60;

// POST /api/coach/attempt — попытка одного слова → оценка фонем (ТЗ §5.6 C-2).
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError(400, "multipart form required");
  const word = String(form.get("word") ?? "").replace(/[^A-Za-z']/g, "");
  if (!word || word.length > 24) return jsonError(400, "bad word");
  const wav = await fileBuffer(form, "wav", 600_000);
  if (!wav) return jsonError(400, "wav required");
  const attempt = Number(form.get("attempt")) || 0;
  const duration = (wav.length - 44) / 32000;

  const mock = () => {
    // Заглушка «учится»: каждая попытка чуть лучше предыдущей.
    const a = mockAssessment("wv", 2.5, `attempt-${attempt}`, word);
    const boost = Math.min(45, attempt * 15);
    a.words.forEach((w) => w.phonemes.forEach((p) => (p.score = Math.min(98, p.score + boost))));
    return Response.json(a);
  };
  if (!(await allowRequest(clientIp(req), "assess", env.twinPerHour * 5))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("assess", env.dailyAssess))) return mock();
  try {
    const result = await assess(wav, word, duration);
    return result ? Response.json(result) : mock();
  } catch (e) {
    if (e instanceof NoSpeechError) return jsonError(422, "no-speech");
    console.error("coach attempt", e);
    return jsonError(502, "assess-failed");
  }
}
