import "server-only";
import type { Assessment } from "../types";
import { assessPronunciation } from "./azure";
import { integrations } from "./env";
import { openaiAssess } from "./openai";

/** Оценка произношения: Azure, если есть его ключ, иначе модель OpenAI. Без ключей — null (заглушка в маршруте). */
export async function assess(wav16: Buffer, reference: string, duration: number): Promise<Assessment | null> {
  const provider = integrations().assess;
  if (provider === "azure") return assessPronunciation(wav16, reference);
  if (provider === "openai") return openaiAssess(wav16, reference, duration);
  return null;
}
