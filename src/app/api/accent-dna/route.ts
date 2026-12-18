import type { AccentInput } from "@/lib/server/accent";
import { claudeAccentDna } from "@/lib/server/claude";
import { isLang } from "@/lib/i18n";
import { integrations } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { mockAccentDna } from "@/lib/server/mock";
import { openaiAccentDna } from "@/lib/server/openai";

export const maxDuration = 30;

// POST /api/accent-dna — паттерн ошибок → развлекательная карточка (ТЗ §5.4).
// Отдельно от /api/assess, чтобы разбор открывался, не дожидаясь LLM.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as AccentInput | null;
  if (!body || !Array.isArray(body.errors) || !body.overall) return jsonError(400, "bad input");
  const input: AccentInput = {
    errors: body.errors.slice(0, 12).map((e) => ({
      expected: String(e.expected).slice(0, 4),
      heard: e.heard ? String(e.heard).slice(0, 4) : undefined,
      word: String(e.word).slice(0, 24),
      score: Number(e.score) || 0,
    })),
    overall: {
      accuracy: Number(body.overall.accuracy) || 0,
      fluency: Number(body.overall.fluency) || 0,
      completeness: Number(body.overall.completeness) || 0,
    },
    // Язык интерфейса: на нём модель пишет регионы и шутку. Старый клиент без поля — русский.
    lang: isLang(body.lang) ? body.lang : "ru",
  };
  const provider = integrations().dna;
  if (!provider) return Response.json(mockAccentDna(input));
  try {
    const dna = provider === "claude" ? await claudeAccentDna(input) : await openaiAccentDna(input);
    return Response.json({ ...dna, lang: input.lang });
  } catch (e) {
    console.error("accent-dna", e);
    return Response.json(mockAccentDna(input));
  }
}
