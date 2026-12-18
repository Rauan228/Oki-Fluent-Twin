import { env } from "@/lib/server/env";
import { fileBuffer, jsonError } from "@/lib/server/http";
import { transcribeAnswer } from "@/lib/server/openai";
import { allowDaily, allowRequest, clientIp } from "@/lib/server/sessions";
import { isTypeAxis, matchOption, parseWav, speechLevel, VOICE_OPTIONS, voiceSignals, whisperPrompt } from "@/lib/voiceAnswer";

export const maxDuration = 30;

/** 16 кГц PCM16 mono: 8 с ≈ 256 КБ — с запасом на 24 кГц и заголовки. */
const MAX_ANSWER_BYTES = 400_000;
const MAX_ANSWER_S = 8;
/** Ниже — тишина или ровный фон: whisper не зовём (с подсказкой он может «услышать» её текст). */
const MIN_SPEECH_LEVEL = 0.01;

// POST /api/type/answer — голосовой ответ опроса Speaking Type: WAV + вопрос → какой вариант сказан и замеры речи.
// Только whisper-1 (~0,05 ¢ за ответ). Звук не сохраняется.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError(400, "multipart form required");
  const axis = form.get("axis");
  if (!isTypeAxis(axis)) return jsonError(400, "unknown question");
  const wav = await fileBuffer(form, "wav", MAX_ANSWER_BYTES);
  if (!wav) return jsonError(400, "wav required (≤ 400 KB)");
  const pcm = parseWav(wav);
  if (!pcm) return jsonError(400, "PCM16 WAV required");
  if (pcm.duration > MAX_ANSWER_S) return jsonError(400, "answer too long");

  if (!(await allowRequest(clientIp(req), "type-answer", 120))) return jsonError(429, "rate-limited");
  // Тишина — ответ про запись, а не сбой (как no-speech у /api/assess).
  if (pcm.duration < 0.3 || speechLevel(pcm.samples, pcm.sampleRate) < MIN_SPEECH_LEVEL) return jsonError(422, "no-speech");
  // Нет ключа или исчерпан дневной потолок — клиент спокойно переключает вопрос на тап.
  if (!env.openaiKey || !(await allowDaily("type-answer", env.dailyTypeAnswers))) return jsonError(503, "voice-unavailable");

  try {
    const tr = await transcribeAnswer({ data: wav, mime: "audio/wav" }, whisperPrompt(axis));
    // На шуме whisper иногда отдаёт мусор без букв («&&&&&») — это тоже «не расслышали».
    const text = /[a-z]{2,}/i.test(tr.text) ? tr.text.trim() : "";
    const { choice, scores } = matchOption(text, VOICE_OPTIONS[axis]);
    if (choice === null && (!text || tr.noSpeech >= 0.8)) return jsonError(422, "no-speech");
    return Response.json({ choice, scores, heard: text.slice(0, 120), ...voiceSignals(tr.words) });
  } catch (e) {
    console.error("type answer", e);
    return jsonError(502, "recognize-failed");
  }
}
