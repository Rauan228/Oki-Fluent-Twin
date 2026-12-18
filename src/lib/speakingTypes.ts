import type { TypeAxis, TypeLetter } from "./types";

// Контент Speaking Type (docs/LEARNING-TYPE.md §3): семейства, 16 типов, вопросы, реплики кота. Без логики и без React.

/** Выключатель фичи: NEXT_PUBLIC_SPEAKING_TYPE=off убирает тип со всех экранов. */
export const SPEAKING_TYPE_ON = process.env.NEXT_PUBLIC_SPEAKING_TYPE !== "off";

export const DISCLAIMER = "Развлекательная оценка · по одной записи, может меняться";

export type FamilyKey = "FA" | "FM" | "PA" | "PM";

export interface Family {
  name: string;
  about: string;
  /** Кот семейства — существующие иллюстрации, новых не рисуем. */
  img: string;
  /** Фон под котом (у прозрачных PNG). */
  bg: string;
  /** Цвет плиток букв: фон и текст. */
  tile: string;
  border: string;
}

export const FAMILIES: Record<FamilyKey, Family> = {
  FA: {
    name: "Артисты",
    about: "Живой темп и крупная артикуляция: говоришь не останавливаясь и всем лицом.",
    img: "/img/landing/hero-cat.webp",
    bg: "bg-butter",
    tile: "bg-orange text-white",
    border: "border-orange",
  },
  FM: {
    name: "Рэперы",
    about: "Быстрый поток и экономные губы: флоу есть, движений минимум.",
    img: "/img/landing/clip-before.webp",
    bg: "bg-teal",
    tile: "bg-teal text-ink",
    border: "border-teal",
  },
  PA: {
    name: "Дикторы",
    about: "Точность и крупная артикуляция: каждое слово слышно.",
    img: "/img/cat-headphones.webp",
    bg: "bg-lilac",
    tile: "bg-lilac text-lilac-ink",
    border: "border-lilac",
  },
  PM: {
    name: "Часовщики",
    about: "Точность и экономные движения: аккуратно и без лишнего.",
    img: "/img/landing/voice-original.webp",
    bg: "bg-teal",
    tile: "bg-butter text-ink",
    border: "border-butter",
  },
};

export interface TypeInfo {
  name: string;
  about: string;
  strength: string;
  practice: string;
}

export const TYPES: Record<string, TypeInfo> = {
  FABH: { name: "Рок-звезда", about: "Выходишь на сцену без репетиции и говоришь всем лицом. Ошибки — часть шоу.", strength: "Энергия и смелость, речь звучит живо.", practice: "Тормози на одном трудном звуке: скорость съедает форму губ." },
  FABS: { name: "Шоумен", about: "Говоришь легко и с улыбкой, зал на твоей стороне.", strength: "Харизма, не теряешь мысль.", practice: "Проверь концы слов: на скорости они проглатываются." },
  FACH: { name: "Джазмен", about: "Разыгрываешься не сразу, зато потом импровизируешь свободно. Любишь честный разбор.", strength: "Гибкость и выразительная интонация.", practice: "Начинай сразу после «1»: первые секунды трудные только в голове." },
  FACS: { name: "Актёр дубляжа", about: "Сначала вслушиваешься в оригинал, потом озвучиваешь с чувством.", strength: "Точно ловишь интонацию эталона.", practice: "Скажи фразу до того, как послушаешь двойника, и сравни." },
  FMBH: { name: "Рэпер", about: "Быстро, уверенно, губы почти не двигаются — но флоу есть.", strength: "Темп и уверенность.", practice: "На /w/ губы должны «выстрелить» трубочкой — утрируй." },
  FMBS: { name: "Диджей", about: "Ловишь ритм английского и держишь его.", strength: "Чувство ритма и связность.", practice: "Добавь губам амплитуды: ритм есть, звукам не хватает формы." },
  FMCH: { name: "Синхронист", about: "Сначала слушаешь, потом выдаёшь ровный быстрый поток. К себе строг.", strength: "Быстро перерабатываешь услышанное.", practice: "Пусть работает лицо: ты в кадре, а не в будке." },
  FMCS: { name: "Подкастер", about: "Разгоняешься не сразу, зато потом говоришь спокойно и без пауз.", strength: "Ровный поток, тебя приятно слушать.", practice: "Громче и шире: микрофон любит открытый рот." },
  PABH: { name: "Телеведущий", about: "Чётко, крупно, уверенно. Ценишь прямоту.", strength: "Дикция: каждое слово слышно.", practice: "Связывай слова в одну волну, а не чекань по одному." },
  PABS: { name: "Радиоведущий", about: "Говоришь чётко и тепло — тебя приятно слушать.", strength: "Ясная артикуляция и спокойная уверенность.", practice: "Прибавь темп на 20 %: точность уже есть." },
  PACH: { name: "Оперный певец", about: "Репетируешь, пока не прозвучит идеально. Маэстро бывает строг.", strength: "Внимание к каждому звуку.", practice: "Одна запись без перезаписи: живая версия тоже хороша." },
  PACS: { name: "Хорист", about: "Слушаешь, подстраиваешься и звучишь чисто.", strength: "Слух плюс артикуляция — лучшая база для произношения.", practice: "Выступи соло: брось вызов другу." },
  PMBH: { name: "Шахматист", about: "Уверенно и точно, ни одного лишнего движения.", strength: "Хладнокровие, мало ошибок в словах.", practice: "На /w/ и /v/ губам нужен ход — сделай движение видимым." },
  PMBS: { name: "Детектив", about: "Подмечаешь детали и говоришь по делу.", strength: "Слышишь разницу звуков.", practice: "Проверь улику на видео: на /w/ губы должны округлиться." },
  PMCH: { name: "Часовщик", about: "Собираешь фразу по деталям, медленно и аккуратно. Любишь точный разбор.", strength: "Аккуратность.", practice: "Та же фраза на 20 % быстрее: механизм уже собран." },
  PMCS: { name: "Наблюдатель", about: "Сначала всё слушаешь и замечаешь, говоришь тихо и точно.", strength: "Внимательный слух.", practice: "Голос громче: уверенность слышно раньше акцента." },
};

export const AXIS_ORDER: TypeAxis[] = ["tempo", "mouth", "start", "tone"];

export const AXES: Record<TypeAxis, { title: string; poles: [TypeLetter, TypeLetter] }> = {
  tempo: { title: "Темп", poles: ["F", "P"] },
  mouth: { title: "Губы", poles: ["A", "M"] },
  start: { title: "Старт", poles: ["B", "C"] },
  tone: { title: "Тон кота", poles: ["H", "S"] },
};

/** Подпись под плиткой буквы. */
export const LETTER_LABEL: Record<TypeLetter, string> = {
  F: "Поток",
  P: "Точность",
  A: "Актёр",
  M: "Минимум",
  B: "Сразу в бой",
  C: "Разгон",
  H: "Строгий кот",
  S: "Добрый кот",
};

export interface Question {
  axis: TypeAxis;
  text: string;
  options: { label: string; value: number }[];
}

/** 4 вопроса по одному тапу. value — 0–1 к первому полюсу оси. */
export const QUESTIONS: Question[] = [
  {
    axis: "tempo",
    text: "Посреди фразы забыл слово. Что делаешь?",
    options: [
      { label: "Говорю другими словами и дальше", value: 1 },
      { label: "Улыбаюсь и показываю руками", value: 0.7 },
      { label: "Останавливаюсь и вспоминаю точное", value: 0 },
    ],
  },
  {
    axis: "mouth",
    text: "Какое у тебя лицо, когда говоришь по-английски?",
    options: [
      { label: "Весь в мимике 🤪", value: 1 },
      { label: "Как обычно", value: 0.5 },
      { label: "Покерфейс 😐", value: 0 },
    ],
  },
  {
    axis: "start",
    text: "Турист на улице спрашивает дорогу по-английски. Ты…",
    options: [
      { label: "Отлично, практика!", value: 1 },
      { label: "Отвечу, но сердце стучит", value: 0.4 },
      { label: "Сделаю вид, что я тоже турист", value: 0 },
    ],
  },
  {
    axis: "tone",
    text: "Ты ошибся в звуке. Как Oki лучше сказать?",
    options: [
      { label: "Прямо: «Это /v/. Ещё раз.»", value: 1 },
      { label: "Мягко: «Почти! Чуть округли губы»", value: 0 },
    ],
  },
];

export function answerLabel(axis: TypeAxis, value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return QUESTIONS.find((q) => q.axis === axis)?.options.find((o) => o.value === value)?.label;
}

export function isTypeCode(v: unknown): v is string {
  return typeof v === "string" && /^[FP][AM][BC][HS]?$/.test(v);
}

export function familyOf(code: string): Family {
  return FAMILIES[(code.slice(0, 2) as FamilyKey)] ?? FAMILIES.FA;
}

/** Имя для показа: полный код — имя типа, неполный — имя семейства. */
export function typeTitle(code: string): string {
  return code.length === 4 ? (TYPES[code]?.name ?? familyOf(code).name) : familyOf(code).name;
}

/** Код для показа: «FMB?» до раскрытия четвёртой буквы. */
export function codeLabel(code: string): string {
  return code.length === 4 ? code : `${code}?`;
}

// --- реплики кота в коуче ---

export type CoachState = "before" | "fail" | "mid" | "good";

export function coachLine(tone: "H" | "S", state: CoachState, c: { word: string; sound: string; close: number; delta: number }): string {
  if (tone === "H") {
    if (state === "before") return `Слово ${c.word}. Звук ${c.sound} — как в подсказке. Поехали.`;
    if (state === "fail") return `Это ещё не ${c.sound}. Ещё раз.`;
    if (state === "mid") return `${c.close}%. Лучше, но дожми до 80.`;
    return `Есть ${c.close}%. Закрепи ещё раз.`;
  }
  if (state === "before") return `Не спеши, это только для тебя. Попробуй ${c.word}.`;
  if (state === "fail") return `Почти! Уже ${c.close}% — чуть сильнее, и получится.`;
  if (state === "mid") return c.delta > 0 ? `Растёшь: +${c.delta}% с первой попытки!` : `Уже ${c.close}% — ты на верном пути.`;
  return `Ура, ${c.close}%! Двойник гордится тобой.`;
}

export function coachTip(letters: { tempo?: TypeLetter; mouth?: TypeLetter; start?: TypeLetter }, state: CoachState): string {
  if (state === "before") return letters.start === "C" ? "Сначала послушай двойника, потом повтори." : "Жми запись — послушать можно и потом.";
  if (state === "good") return letters.tempo === "F" ? "Теперь скажи на обычной скорости." : "Теперь чуть быстрее, сохраняя форму.";
  if (letters.mouth === "M") return "Утрируй движение губ, как будто дуешь на свечу.";
  if (letters.tempo === "P") return "По шагам: сначала форма губ, потом голос.";
  if (letters.tempo === "F") return "Не тормози — поправь губы прямо на ходу.";
  return "Амплитуда есть — направь её в губы.";
}

// --- сравнение двух типов в челлендже ---

const PAIR_LINES: Record<TypeAxis, string> = {
  tempo: "Один тянет вперёд, другой следит за звуками — вместе получится и быстро, и чисто.",
  mouth: "Один говорит всем лицом, другой — одними губами: покажите друг другу /w/.",
  start: "Один прыгает в разговор, другой сначала готовится — идеальная пара для диалога.",
  tone: "Одному нужен строгий тренер, другому — поддержка. Не путайте роли.",
};

export function pairLine(a: string, b: string): { same: number; total: number; line: string } {
  const n = Math.min(a.length, b.length);
  let same = 0;
  let firstDiff: TypeAxis | undefined;
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) same++;
    else firstDiff ??= AXIS_ORDER[i];
  }
  return { same, total: n, line: firstDiff ? PAIR_LINES[firstDiff] : "Вы близнецы по типу — кто из вас ближе к двойнику?" };
}
