import "server-only";
import type { Integrations } from "../types";

// Ключи только на сервере. Без ключа интеграция работает как явно помеченная заглушка.
export const env = {
  openaiKey: process.env.OPENAI_API_KEY,
  // Слушает запись и оценивает звуки (ТЗ §9.1); этап 0 показал, что отличает /w/ от /v/.
  assessModel: process.env.OPENAI_ASSESS_MODEL || "gpt-6.3-astra",
  // medium: на low модель оценивает «по общему впечатлению» и пропускает ошибки (сверка с лингвистами).
  assessEffort: (process.env.OPENAI_ASSESS_EFFORT || "medium") as "low" | "medium" | "high",
  // Текстовая карточка Accent DNA — дешёвая модель.
  textModel: process.env.OPENAI_TEXT_MODEL || "gpt-5.4-mini",
  wavespeedKey: process.env.WAVESPEED_API_KEY,
  // Сколько вариантов двойника генерировать: лучший выбирает Astra (произношение + сходство голоса).
  twinCandidates: Math.max(1, Math.min(3, Number(process.env.TWIN_CANDIDATES || 2))),
  // Видео-двойник платный (~0,01 $/с), поэтому включается явно: LIPSYNC=on.
  lipsync: process.env.LIPSYNC === "on",
  azureKey: process.env.AZURE_SPEECH_KEY,
  azureRegion: process.env.AZURE_SPEECH_REGION,
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  blobToken: process.env.BLOB_READ_WRITE_TOKEN,
  kvUrl: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  kvToken: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
  sessionSecret: process.env.SESSION_SECRET,
  cronSecret: process.env.CRON_SECRET,
  twinPerHour: Number(process.env.RATE_LIMIT_TWIN_PER_HOUR || 12),
  // Дневные потолки — страховка бюджета, даже если ссылку разошлют широко.
  dailyTwins: Number(process.env.DAILY_TWIN_LIMIT || 60),
  dailyAssess: Number(process.env.DAILY_ASSESS_LIMIT || 400),
  dailyLipsync: Number(process.env.DAILY_LIPSYNC_LIMIT || 15),
  // Голосовые ответы опроса Speaking Type: только whisper-1, ~0,05 ¢ за ответ.
  dailyTypeAnswers: Number(process.env.DAILY_TYPE_ANSWER_LIMIT || 2000),
};

export function integrations(): Integrations {
  return {
    assess: env.azureKey && env.azureRegion ? "azure" : env.openaiKey ? "openai" : null,
    twin: env.wavespeedKey ? "wavespeed" : null,
    dna: env.anthropicKey ? "claude" : env.openaiKey ? "openai" : null,
    lipsync: Boolean(env.wavespeedKey && env.lipsync),
    kv: Boolean(env.kvUrl && env.kvToken),
  };
}
