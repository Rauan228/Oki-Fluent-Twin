import "server-only";
import type { Lang } from "../i18n";
import type { AccentDna } from "../types";

// Accent DNA (ТЗ §9.4): развлекательная эвристика по паттерну ошибок, не классификатор.
// Промпт и схема общие для Claude и OpenAI.

export interface AccentInput {
  errors: { expected: string; heard?: string; word: string; score: number }[];
  overall: { accuracy: number; fluency: number; completeness: number };
  /** Язык карточки — язык интерфейса пользователя. */
  lang: Lang;
}

export const ACCENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["regions", "enemy", "joke"],
  properties: {
    regions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "pct"],
        properties: { name: { type: "string" }, pct: { type: "integer" } },
      },
    },
    enemy: { type: "string" },
    joke: { type: "string" },
  },
};

// Язык ответа: названия регионов и шутка — на языке интерфейса; примеры даём на нём же, чтобы модель не съезжала в русский.
const LANG_RULES: Record<Lang, { name: string; regions: string; joke: string }> = {
  ru: { name: "по-русски", regions: "«Казахстан», «Россия», «Техас», «Голливуд»", joke: "«Губы любят /v/.»" },
  en: { name: "по-английски", regions: "«Kazakhstan», «Russia», «Texas», «Hollywood»", joke: "«Your lips love /v/.»" },
  kk: {
    name: "по-казахски, кириллицей, на «сен»",
    regions: "«Қазақстан», «Ресей», «Техас», «Голливуд»",
    joke: "«Ернің /v/ дыбысын жақсы көреді.»",
  },
};

export function accentSystem(lang: Lang): string {
  const r = LANG_RULES[lang] ?? LANG_RULES.ru;
  return `Ты пишешь развлекательную карточку «Accent DNA» для приложения изучения английского Oki.
Тебе дают ошибки произношения пользователя: какой звук ожидался, что услышал распознаватель, в каком слове, и общие оценки.
Аудитория — русско- и казахоязычные, но угадывай по паттерну ошибок, а не по этому факту.
Пиши ${r.name}.
Верни:
- regions: 2–3 региона или страны, на чей акцент это похоже, с процентами в сумме 100, названия ${r.name} (${r.regions}). Если ошибок почти нет — один из регионов носительский.
- enemy: главный проблемный звук в виде «/w/».
- joke: одна короткая добрая шутка ${r.name}, до 40 символов, без оскорблений. Например ${r.joke}`;
}

export function normalizeDna(d: AccentDna): AccentDna {
  const regions = d.regions.filter((r) => r.name && r.pct > 0).slice(0, 3);
  const sum = regions.reduce((s, r) => s + r.pct, 0) || 1;
  const scaled = regions.map((r) => ({ name: r.name, pct: Math.round((r.pct * 100) / sum) }));
  if (scaled.length) scaled[0].pct += 100 - scaled.reduce((s, r) => s + r.pct, 0);
  return { regions: scaled, enemy: d.enemy, joke: d.joke.slice(0, 60) };
}
