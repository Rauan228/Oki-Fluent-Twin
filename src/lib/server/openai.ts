import "server-only";
import { phonemeSpans } from "../phonemeTiming";
import { normWord, TARGET_PHONEMES, wordPhonemes } from "../phrases";
import type { AccentDna, Assessment, WordResult } from "../types";
import { ACCENT_SCHEMA, accentSystem, normalizeDna, type AccentInput } from "./accent";
import { env } from "./env";

// OpenAI: модель слушает запись и оценивает звуки, whisper-1 даёт тайминги слов,
// текстовая модель пишет Accent DNA. Всё через REST, ключ только на сервере.

const API = "https://api.openai.com/v1";

// $ за 1M токенов вход/выход. Ключ проекта не видит usage API, поэтому расход пишем в лог сами:
// строки «[cost] {...}» суммирует deploy/monitor.py. Модели без цены логируются только токенами.
const PRICES: Record<string, [number, number]> = { "gpt-6.3-astra": [8, 40] };
const WHISPER_PER_MIN = 0.006;

function logCost(model: string, usd: number | null, extra: object) {
  console.info(`[cost] ${JSON.stringify({ model, usd: usd === null ? null : +usd.toFixed(5), ...extra })}`);
}

export interface AudioPart {
  data: Buffer;
  mime: string;
}

function audioItem(a: AudioPart) {
  return { type: "input_audio", audio_url: `data:${a.mime};base64,${a.data.toString("base64")}` };
}

async function responsesJson<T>(model: string, content: unknown[], name: string, schema: object, extra: object = {}): Promise<T> {
  const res = await fetch(`${API}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input: [{ role: "user", content }],
      text: { format: { type: "json_schema", name, schema, strict: true } },
      ...extra,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    usage?: { input_tokens: number; output_tokens: number };
    output?: { type: string; content?: { type: string; text?: string }[] }[];
  };
  if (data.usage) {
    const price = PRICES[model];
    const { input_tokens: inp, output_tokens: out } = data.usage;
    logCost(model, price ? (inp * price[0] + out * price[1]) / 1e6 : null, { name, in: inp, out });
  }
  const part = data.output?.find((o) => o.type === "message")?.content?.find((c) => c.type === "output_text");
  if (!part?.text) throw new Error("OpenAI: empty or refused response");
  return JSON.parse(part.text) as T;
}

/** whisper-1 — единственная модель OpenAI с таймингами слов. */
export async function transcribeWords(audio: AudioPart, prompt: string): Promise<{ word: string; start: number; end: number }[]> {
  const form = new FormData();
  const ext = audio.mime.includes("mpeg") ? "mp3" : "wav";
  form.append("file", new Blob([new Uint8Array(audio.data)], { type: audio.mime }), `audio.${ext}`);
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("language", "en");
  form.append("prompt", prompt);
  const res = await fetch(`${API}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.openaiKey}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`whisper ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { duration?: number; words?: { word: string; start: number; end: number }[] };
  logCost("whisper-1", ((data.duration ?? 0) / 60) * WHISPER_PER_MIN, { sec: data.duration });
  return data.words ?? [];
}

/** Голосовой ответ опроса (src/app/api/type/answer): текст, слова с таймингами и «нет речи» по сегментам whisper. */
export async function transcribeAnswer(audio: AudioPart, prompt: string): Promise<{ text: string; words: { word: string; start: number; end: number }[]; noSpeech: number }> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio.data)], { type: audio.mime }), "answer.wav");
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  form.append("language", "en");
  form.append("prompt", prompt);
  const res = await fetch(`${API}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.openaiKey}` },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`whisper ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {
    text?: string;
    duration?: number;
    words?: { word: string; start: number; end: number }[];
    segments?: { no_speech_prob?: number }[];
  };
  logCost("whisper-1", ((data.duration ?? 0) / 60) * WHISPER_PER_MIN, { sec: data.duration, name: "type-answer" });
  const probs = (data.segments ?? []).map((s) => s.no_speech_prob ?? 0);
  return { text: data.text ?? "", words: data.words ?? [], noSpeech: probs.length ? Math.min(...probs) : 0 };
}

/**
 * Привязывает распознанные слова к словам эталона. Распознаватель «исправляет» акцент и иногда
 * пропускает слова — пропуски делят соседний промежуток поровну.
 */
export function alignWords(reference: string, heard: { word: string; start: number; end: number }[], duration: number) {
  const tokens = reference.split(/\s+/).filter(Boolean);
  const times: ({ start: number; end: number } | null)[] = tokens.map(() => null);
  let j = 0;
  tokens.forEach((t, i) => {
    for (let k = j; k < Math.min(heard.length, j + 4); k++) {
      if (normWord(heard[k].word) === normWord(t)) {
        times[i] = { start: heard[k].start, end: heard[k].end };
        j = k + 1;
        return;
      }
    }
  });
  if (times.every((t) => !t)) {
    // Ничего не совпало — делим запись поровну, чтобы интерфейс всё равно работал.
    const lead = Math.min(0.5, duration * 0.05);
    const per = Math.max(0.2, (duration - lead) / tokens.length);
    return tokens.map((text, i) => ({ text, start: lead + i * per, end: lead + (i + 0.9) * per }));
  }
  let i = 0;
  while (i < tokens.length) {
    if (times[i]) {
      i++;
      continue;
    }
    let k = i;
    while (k < tokens.length && !times[k]) k++;
    const from = i > 0 ? times[i - 1]!.end : 0;
    let to = k < tokens.length ? times[k]!.start : duration;
    let take = k - i;
    // Пропущенное слово в начале: whisper отдал его время соседу. Делим с ним.
    if (to - from < 0.12 * take && k < tokens.length) {
      to = times[k]!.end;
      take += 1;
    }
    const step = (to - from) / take;
    for (let m = 0; m < take; m++) times[i + m] = { start: from + m * step, end: from + (m + 1) * step };
    i = k + 1;
  }
  // Слишком короткое слово (whisper «съел» его) делит промежуток с соседом по длине слов.
  for (let n = 0; n < tokens.length - 1; n++) {
    const a = times[n]!;
    const b = times[n + 1]!;
    if (a.end - a.start >= 0.12) continue;
    const share = tokens[n].length / (tokens[n].length + tokens[n + 1].length);
    a.end = b.start = a.start + share * (b.end - a.start);
  }
  return tokens.map((text, n) => ({ text, ...times[n]! }));
}

/** Модель не услышала фразу — клиент просит перезаписать (как NoMatch у Azure). */
export class NoSpeechError extends Error {}

interface AstraWord {
  text: string;
  score: number;
  targets: { ipa: string; score: number; heard: string }[];
}
interface AstraAssessment {
  words: AstraWord[];
  fluency: number;
  completeness: number;
}

const ASSESS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["words", "fluency", "completeness"],
  properties: {
    fluency: { type: "integer" },
    completeness: { type: "integer" },
    words: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "score", "targets"],
        properties: {
          text: { type: "string" },
          score: { type: "integer" },
          targets: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["ipa", "score", "heard"],
              properties: { ipa: { type: "string" }, score: { type: "integer" }, heard: { type: "string" } },
            },
          },
        },
      },
    },
  },
};

// Сверка с транскрипциями лингвистов (Speech Accent Archive): подсказка про типичные ошибки русско- и казахоязычных
// толкала модель к стереотипу, а низкий уровень рассуждения — к оценке «по общему впечатлению».
function assessPrompt(reference: string, targets: string[]) {
  const list = targets.map((t) => `/${t}/`).join(", ");
  return `You are a phonetician checking English pronunciation against General American.
The speaker was asked to read exactly: "${reference}"
Listen carefully to EACH occurrence separately — the same speaker may get a sound right in one word and wrong in another. Do not infer from the speaker's overall accent or fluency.
For EVERY word of the reference, in order, give an accuracy score 0-100 (100 = native-like, below 60 = clearly wrong).
For each occurrence of ${list} inside that word, return {ipa, score 0-100, heard}, where "heard" is the IPA sound actually produced: the same symbol if correct; e.g. "d" for /ð/ said as [d], "f" for final /v/ devoiced to [f], "v" for /w/ said as [v], "" if omitted.
If a word was skipped, score it 0. Also give fluency and completeness 0-100.`;
}

/** Пофонемная оценка через модель, которая слышит аудио, + тайминги whisper. */
export async function openaiAssess(wav16: Buffer, reference: string, duration: number): Promise<Assessment> {
  const audio = { data: wav16, mime: "audio/wav" };
  const words0 = reference.split(/\s+/).filter(Boolean);
  const targets = TARGET_PHONEMES.filter((t) => words0.some((w) => wordPhonemes(w).includes(t)));
  const [judged, heard] = await Promise.all([
    responsesJson<AstraAssessment>(
      env.assessModel,
      [audioItem(audio), { type: "input_text", text: assessPrompt(reference, targets.length ? targets : TARGET_PHONEMES) }],
      "assessment",
      ASSESS_SCHEMA,
      { reasoning: { effort: env.assessEffort } },
    ),
    transcribeWords(audio, reference).catch((e) => {
      console.warn("whisper", e);
      return [];
    }),
  ]);
  const timed = alignWords(reference, heard, duration);
  const words: WordResult[] = timed.map((t, i) => {
    const j = judged.words.find((w, k) => k === i && normWord(w.text) === normWord(t.text)) ?? judged.words.find((w) => normWord(w.text) === normWord(t.text));
    const score = clamp(j?.score ?? 0);
    const ph = wordPhonemes(t.text);
    const queue = [...(j?.targets ?? [])];
    // Звуки внутри слова — по типичной длительности, а не поровну (стенд scripts/lips: 80 % ошибок 15 мс вместо 26).
    const spans = phonemeSpans(ph, t.start, t.end);
    return {
      text: t.text,
      score,
      start: t.start,
      end: t.end,
      phonemes: ph.map((ipa, n) => {
        const target = TARGET_PHONEMES.includes(ipa) ? takeTarget(queue, ipa) : undefined;
        const heardIpa = target?.heard && target.heard !== ipa ? target.heard : undefined;
        return {
          ipa,
          score: clamp(target ? target.score : Math.max(score, 70)),
          start: +spans[n].start.toFixed(3),
          end: +spans[n].end.toFixed(3),
          heard: heardIpa,
        };
      }),
    };
  });
  const accuracy = Math.round(words.reduce((s, w) => s + w.score, 0) / Math.max(1, words.length));
  const fluency = clamp(judged.fluency);
  const completeness = clamp(judged.completeness);
  if (completeness <= 10 && accuracy <= 10) throw new NoSpeechError("no speech");
  return {
    words,
    overall: { pron: Math.round(0.6 * accuracy + 0.2 * fluency + 0.2 * completeness), accuracy, fluency, completeness },
  };
}

function takeTarget(queue: AstraWord["targets"], ipa: string) {
  const i = queue.findIndex((q) => q.ipa === ipa || q.ipa === `/${ipa}/`);
  return i >= 0 ? queue.splice(i, 1)[0] : undefined;
}

function clamp(n: number) {
  return Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
}

const JUDGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["candidates"],
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pron", "same_speaker"],
        properties: { pron: { type: "integer" }, same_speaker: { type: "integer" } },
      },
    },
  },
};

/**
 * Этап 0 показал: клон то копирует акцент, то теряет тембр, и от запуска к запуску по-разному.
 * Поэтому генерируем несколько вариантов, а модель слушает их рядом с оригиналом.
 */
export async function judgeTwins(original: AudioPart, candidates: AudioPart[], text: string) {
  const content: unknown[] = [{ type: "input_text", text: "Audio A — the original speaker:" }, audioItem(original)];
  candidates.forEach((c, i) => content.push({ type: "input_text", text: `Candidate ${i + 1}:` }, audioItem(c)));
  content.push({
    type: "input_text",
    text: `Every audio reads "${text}". For each candidate, in order, return:
pron — how native-like its General American pronunciation is, 0-100 (accented sounds like /v/ instead of /w/ must lower it);
same_speaker — how likely the candidate has the same voice identity and timbre as audio A, 0-100.`,
  });
  const r = await responsesJson<{ candidates: { pron: number; same_speaker: number }[] }>(env.assessModel, content, "twin_judge", JUDGE_SCHEMA, {
    reasoning: { effort: "low" },
  });
  return candidates.map((_, i) => ({ pron: clamp(r.candidates[i]?.pron ?? 0), similarity: clamp(r.candidates[i]?.same_speaker ?? 0) }));
}

export async function openaiAccentDna(input: AccentInput): Promise<AccentDna> {
  const parsed = await responsesJson<AccentDna>(
    env.textModel,
    [{ type: "input_text", text: `${accentSystem(input.lang)}\n\nДанные:\n${JSON.stringify({ errors: input.errors, overall: input.overall })}` }],
    "accent_dna",
    ACCENT_SCHEMA,
  );
  return normalizeDna(parsed);
}
