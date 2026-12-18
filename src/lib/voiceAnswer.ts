import type { TypeAxis, VoiceAnswerSignal } from "./types";

// Голосовые ответы опроса Speaking Type: английские фразы вариантов, сопоставление расшифровки whisper с вариантом,
// замеры речи по таймингам слов, разбор WAV. Общий модуль для сервера, клиента и тестов, без сети.

/**
 * Что сказать вслух — по индексу вариантов QUESTIONS (src/lib/speakingTypes.ts). Фразы английские во всех языках
 * интерфейса, как фразы записи, поэтому живут здесь, а не в словарях. Ключевые слова вариантов не пересекаются.
 */
export const VOICE_OPTIONS: Record<TypeAxis, string[]> = {
  tempo: ["I explain it in other words", "I smile and use my hands", "I stop and think of the word"],
  mouth: ["My whole face is moving", "Just like usual", "I keep a poker face"],
  start: ["Great, free practice!", "I answer, but I'm nervous", "I pretend I'm a tourist too"],
  tone: ["Tell me straight", "Be gentle with me"],
};

export function isTypeAxis(v: unknown): v is TypeAxis {
  return v === "tempo" || v === "mouth" || v === "start" || v === "tone";
}

/** Подсказка whisper: словарь ответа повышает шанс узнать слова с акцентом. */
export function whisperPrompt(axis: TypeAxis): string {
  return `Answer options: ${VOICE_OPTIONS[axis].map((o) => `"${o}."`).join(" ")}`;
}

// --- сопоставление ---

export const MATCH = { minScore: 0.6, minMargin: 0.15, minWordSim: 0.5 };

const CONTRACTIONS: Record<string, string> = {
  "i'm": "i am",
  "it's": "it is",
  "that's": "that is",
  "don't": "do not",
  "can't": "can not",
  "i'll": "i will",
  "i've": "i have",
  "i'd": "i would",
};

const STOP = new Set(["i", "am", "a", "an", "the", "my", "me", "it", "is", "in", "of", "to", "too", "and", "but", "so", "just", "with", "use", "be", "do", "not", "will", "would", "have", "that", "um", "uh", "er", "erm", "hmm", "ah", "eh", "mm", "oh", "okay", "ok", "yeah", "well"]);

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/\b[a-z]+'[a-z]+\b/g, (w) => CONTRACTIONS[w] ?? w.replace(/'/g, ""))
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const tokens = (s: string) => (s ? s.split(" ") : []);
const content = (s: string) => tokens(normalize(s)).filter((w) => !STOP.has(w));

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Похожесть слов 0–1 по расстоянию Левенштейна: «vords» ≈ «words», «pocker» ≈ «poker». */
export function wordSim(a: string, b: string): number {
  const n = Math.max(a.length, b.length);
  return n ? 1 - lev(a, b) / n : 1;
}

/** Насколько вариант покрыт расшифровкой: среднее по ключевым словам варианта лучшей похожести (слово или два слитно). */
function coverage(option: string[], heard: string[]): number {
  if (!option.length) return 0;
  const cands = [...heard, ...heard.slice(1).map((w, i) => heard[i] + w)];
  const best = (w: string) => Math.max(0, ...cands.map((c) => wordSim(w, c)));
  const sims = option.map(best);
  // Whisper слил два слова варианта в одно («pockerface»): сравниваем пару слов варианта слитно.
  for (let i = 1; i < option.length; i++) {
    const pair = best(option[i - 1] + option[i]);
    if (pair > sims[i - 1]) sims[i - 1] = pair;
    if (pair > sims[i]) sims[i] = pair;
  }
  return sims.reduce((a, s) => a + (s >= MATCH.minWordSim ? s : 0), 0) / option.length;
}

/**
 * Какой вариант сказал человек. null — не уверены: тишина, шум, чужая фраза или два варианта сразу
 * (whisper иногда пересказывает подсказку целиком). Порог и отрыв от второго места — MATCH.
 */
export function matchOption(text: string, options: string[]): { choice: number | null; scores: number[] } {
  const heard = content(text);
  const all = tokens(normalize(text));
  const scores = options.map((o) => {
    const opt = content(o);
    // Короткие варианты из служебных слов («Just like usual») сравниваем по всем словам.
    const cov = coverage(opt.length ? opt : tokens(normalize(o)), opt.length ? heard : all);
    const whole = wordSim(opt.join(""), heard.join(""));
    return Math.round((0.8 * cov + 0.2 * whole) * 1000) / 1000;
  });
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]);
  const [best, second] = [order[0], order[1]];
  const ok = best && best[0] >= MATCH.minScore && (!second || best[0] - second[0] >= MATCH.minMargin);
  return { choice: ok ? best[1] : null, scores };
}

// --- замеры речи ---

const FILLER = /^(u+m+|u+h+|e+r+m*|h+m+|a+h+|e+h+|m{2,})$/;

/** Замеры по таймингам слов whisper: время до первого слова, слова в минуту, паузы и запинки. */
export function voiceSignals(words: { word: string; start: number; end: number }[]): Omit<VoiceAnswerSignal, "level"> {
  const ws = words.filter((w) => normalize(w.word)).sort((a, b) => a.start - b.start);
  if (!ws.length) return { pauses: 0, fillers: 0 };
  const fillers = ws.filter((w) => FILLER.test(normalize(w.word))).length;
  let pauses = 0;
  for (let i = 1; i < ws.length; i++) if (ws[i].start - ws[i - 1].end >= 0.35) pauses++;
  const span = ws[ws.length - 1].end - ws[0].start;
  const wpm = ws.length >= 2 && span >= 0.3 ? Math.round((ws.length / span) * 60) : undefined;
  return { onset: Math.round(ws[0].start * 100) / 100, wpm, pauses, fillers };
}

// --- WAV ---

/** PCM16 mono/stereo WAV → отсчёты первого канала. null — не WAV или не PCM16. */
export function parseWav(buf: Uint8Array): { samples: Float32Array; sampleRate: number; duration: number } | null {
  if (buf.length < 44) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (o: number) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let o = 12;
  let fmt: { channels: number; rate: number; bits: number; format: number } | null = null;
  while (o + 8 <= buf.length) {
    const id = tag(o);
    const size = view.getUint32(o + 4, true);
    const body = o + 8;
    if (id === "fmt " && body + 16 <= buf.length) {
      fmt = { format: view.getUint16(body, true), channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16 || !fmt.channels || !fmt.rate) return null;
      const end = Math.min(buf.length, body + size);
      const n = Math.floor((end - body) / (2 * fmt.channels));
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = view.getInt16(body + i * 2 * fmt.channels, true) / 32768;
      return { samples, sampleRate: fmt.rate, duration: n / fmt.rate };
    }
    o = body + size + (size % 2);
  }
  return null;
}

/** «Есть ли голос»: громкость 95-го перцентиля 20-мс кадров. Тишина и ровный фон дают меньше 0.01. */
export function speechLevel(samples: Float32Array, sampleRate: number): number {
  const frame = Math.max(1, Math.round(sampleRate * 0.02));
  const levels: number[] = [];
  for (let i = 0; i + frame <= samples.length; i += frame) {
    let s = 0;
    for (let j = i; j < i + frame; j++) s += samples[j] * samples[j];
    levels.push(Math.sqrt(s / frame));
  }
  if (!levels.length) return 0;
  levels.sort((a, b) => a - b);
  return levels[Math.floor(0.95 * (levels.length - 1))];
}
