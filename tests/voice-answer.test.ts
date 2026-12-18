import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { computeSpeakingType } from "@/lib/speakingType";
import { QUESTIONS } from "@/lib/speakingTypes";
import type { Assessment, LipFrame, VoiceAnswerSignal } from "@/lib/types";
import { matchOption, normalize, parseWav, speechLevel, VOICE_OPTIONS, voiceSignals } from "@/lib/voiceAnswer";

// Голосовые ответы опроса: сопоставление расшифровки с вариантом, замеры речи, вклад в тип, API на плохом входе.

describe("варианты", () => {
  it("на каждый вариант опроса есть английская фраза", () => {
    for (const q of QUESTIONS) expect(VOICE_OPTIONS[q.axis]).toHaveLength(q.values.length);
  });

  it("каждая фраза узнаёт сама себя и только себя", () => {
    for (const opts of Object.values(VOICE_OPTIONS)) opts.forEach((o, i) => expect(matchOption(o, opts).choice).toBe(i));
  });
});

describe("matchOption", () => {
  const cases: [keyof typeof VOICE_OPTIONS, string, number | null][] = [
    // регистр, пунктуация, сокращения
    ["tempo", "I EXPLAIN IT, IN OTHER WORDS!!!", 0],
    ["start", "i am nervous but i answer", 1],
    ["start", "I pretend I'm a tourist, too.", 2],
    ["start", "I pretend Im a tourist too", 2],
    // акцент в расшифровке whisper: w→v, оглушение, лишние/съеденные буквы
    ["tempo", "I explain it in ozer vords", 0],
    ["tempo", "Ai smile and juz my hends", 1],
    ["tempo", "Uh, I stop and sink of the vord", 2],
    ["mouth", "My hole face is muving", 0],
    ["mouth", "I keep a pockerface", 2],
    ["mouth", "Just like ujual", 1],
    ["start", "Grate, free praktis", 0],
    ["start", "I ansver but I am nervus", 1],
    ["tone", "Tell me strait", 0],
    ["tone", "Be jentle vith me", 1],
    // частичный ответ — ключевые слова есть
    ["tone", "gentle please", 1],
    ["mouth", "poker face", 2],
    // шум, тишина, чужое, несколько вариантов сразу
    ["tempo", "", null],
    ["tempo", "Thank you for watching.", null],
    ["mouth", "What is the weather today", null],
    ["tone", "Tell me straight. Be gentle with me.", null],
    ["start", "Answer options: Great, free practice. I answer, but I'm nervous. I pretend I'm a tourist too.", null],
  ];
  for (const [axis, text, want] of cases) {
    it(`${axis}: «${text}» → ${want}`, () => {
      expect(matchOption(text, VOICE_OPTIONS[axis]).choice).toBe(want);
    });
  }

  it("normalize раскрывает сокращения и убирает пунктуацию", () => {
    expect(normalize("I’m  NERVOUS, but…")).toBe("i am nervous but");
  });
});

describe("voiceSignals", () => {
  it("время до первого слова, темп, паузы и запинки", () => {
    const s = voiceSignals([
      { word: "Um", start: 0.9, end: 1.1 },
      { word: "I", start: 1.2, end: 1.3 },
      { word: "stop", start: 1.35, end: 1.6 },
      { word: "and", start: 2.1, end: 2.2 },
      { word: "think", start: 2.25, end: 2.5 },
    ]);
    expect(s.onset).toBe(0.9);
    expect(s.fillers).toBe(1);
    expect(s.pauses).toBe(1);
    expect(s.wpm).toBe(Math.round((5 / 1.6) * 60));
  });

  it("без слов — нули, без темпа", () => {
    expect(voiceSignals([])).toEqual({ pauses: 0, fillers: 0 });
  });
});

describe("Speaking Type с голосовыми ответами", () => {
  const demo = JSON.parse(readFileSync("public/demo/manifest.json", "utf8")) as { assessment: Assessment; frames: LipFrame[] };
  const base = { retakes: 0, quiz: { tempo: 0.7, start: 0.4 }, coach: [], twinPlays: 0, langsTried: 0, reveal4: false, assessment: demo.assessment, frames: demo.frames };
  const fast: VoiceAnswerSignal = { onset: 0.4, wpm: 190, pauses: 0, fillers: 0, level: 0.09 };
  const slow: VoiceAnswerSignal = { onset: 2.6, wpm: 70, pauses: 2, fillers: 2, level: 0.015 };

  it("без голосовых ответов — как раньше: одна запись, без строки про голос", () => {
    const t = computeSpeakingType(base);
    expect(t.recordings).toBe(1);
    expect(t.axes[0].parts.voice).toBeUndefined();
    expect(computeSpeakingType({ ...base, voice: [] })).toEqual(t);
  });

  it("голос двигает темп и старт, губы и тон не трогает", () => {
    const f = computeSpeakingType({ ...base, voice: [fast, fast, fast, fast] });
    const s = computeSpeakingType({ ...base, voice: [slow, slow, slow, slow] });
    expect(f.recordings).toBe(5);
    expect(f.axes[0].value).toBeGreaterThan(s.axes[0].value);
    expect(f.axes[2].value).toBeGreaterThan(s.axes[2].value);
    expect(f.axes[0].letter).toBe("F");
    expect(s.axes[2].letter).toBe("C");
    expect(f.axes[1]).toEqual(s.axes[1]);
    expect(f.axes[3]).toEqual(s.axes[3]);
    expect(f.axes[0].evidence.join(" ")).toMatch(/Голосовые ответы \(4\)/);
  });

  it("без записи тип строится по ответам и голосу", () => {
    const t = computeSpeakingType({ retakes: 0, quiz: { tempo: 0, start: 1 }, coach: [], twinPlays: 0, langsTried: 0, reveal4: true, voice: [slow, slow] });
    expect(t.code).toHaveLength(4);
    expect(t.recordings).toBe(2);
  });
});

// --- API ---

function wav(samples: Float32Array, rate = 16000): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.round(s * 32767), true));
  return new Blob([buf], { type: "audio/wav" });
}
const tone = (sec: number) => Float32Array.from({ length: sec * 16000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / 16000));

describe("WAV", () => {
  it("parseWav читает свой WAV и отвергает чужое", async () => {
    const p = parseWav(new Uint8Array(await wav(tone(1)).arrayBuffer()));
    expect(p?.sampleRate).toBe(16000);
    expect(p?.duration).toBeCloseTo(1, 2);
    expect(speechLevel(p!.samples, 16000)).toBeGreaterThan(0.1);
    expect(parseWav(new TextEncoder().encode("RIFF....not a wave file at all, just text................"))).toBeNull();
  });
});

describe("POST /api/type/answer", () => {
  let POST: (req: Request) => Promise<Response>;
  beforeAll(async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    // Тест не должен ходить в сеть ни при каком исходе.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("network disabled in tests")));
    ({ POST } = await import("@/app/api/type/answer/route"));
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const call = (form?: FormData, headers: Record<string, string> = {}) =>
    POST(new Request("http://x/api/type/answer", { method: "POST", body: form ?? "garbage", headers: { "x-forwarded-for": "10.0.0.1", ...headers } }));
  const form = (axis: string | null, file?: Blob) => {
    const f = new FormData();
    if (axis !== null) f.append("axis", axis);
    if (file) f.append("wav", file, "a.wav");
    return f;
  };

  it("не multipart → 400", async () => {
    expect((await call(undefined, { "content-type": "text/plain" })).status).toBe(400);
  });
  it("неизвестный вопрос → 400", async () => {
    expect((await call(form("colour", wav(tone(1))))).status).toBe(400);
  });
  it("нет файла → 400", async () => {
    expect((await call(form("tempo"))).status).toBe(400);
  });
  it("не WAV → 400", async () => {
    expect((await call(form("tempo", new Blob(["not audio at all"], { type: "audio/wav" })))).status).toBe(400);
  });
  it("слишком большой файл → 400", async () => {
    expect((await call(form("tempo", new Blob([new Uint8Array(500_000)])))).status).toBe(400);
  });
  it("слишком длинный ответ → 400", async () => {
    expect((await call(form("tempo", wav(new Float32Array(9 * 8000), 8000)))).status).toBe(400);
  });
  it("тишина → 422 без вызова whisper", async () => {
    const res = await call(form("tempo", wav(new Float32Array(16000))));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "no-speech" });
  });
  it("звук есть, ключа нет → 503: клиент переключает вопрос на тап", async () => {
    const res = await call(form("mouth", wav(tone(1))));
    expect(res.status).toBe(503);
  });
});
