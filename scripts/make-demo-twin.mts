// Двойник для демо «Смотреть пример» — как в настоящем режиме: клон голоса «оригинала» (Qwen3 на WaveSpeed),
// несколько вариантов, лучший выбирают оценщик звуков (/w/ должен звучать как /w/) и судья сходства голоса.
//
// Запуск из корня репозитория (нужны ffmpeg, OPENAI_API_KEY и WAVESPEED_API_KEY):
//   set -a; . ./.env.local; set +a
//   npx tsx --conditions=react-server scripts/make-demo-twin.mts [--candidates 3]
// Пишет public/demo/twin.wav, public/demo/word-wow.wav и scripts/cat3d/twin-judge.json (оценки для манифеста),
// варианты для прослушивания — в spike/out/demo-twin-<время>/. Потом видео: python3 scripts/make-cat-demo.py --align …
// Стоимость ≈ 10 ¢: клон ≈ 0,5 ¢ за вариант, оценка ≈ 1,5 ¢ за вариант, судья ≈ 3 ¢.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PHRASES } from "../src/lib/phrases";
import { judgeTwins, openaiAssess, type AudioPart } from "../src/lib/server/openai";
import { cloneSpeak, deleteTasks, uploadMedia } from "../src/lib/server/wavespeed";

const TEXT = PHRASES.wv.text;
const args = process.argv.slice(2);
const N = Math.max(2, Math.min(4, Number(args[args.indexOf("--candidates") + 1]) || 3));
if (!process.env.OPENAI_API_KEY || !process.env.WAVESPEED_API_KEY) throw new Error("Нужны OPENAI_API_KEY и WAVESPEED_API_KEY");

const ff = (input: string | Buffer, ...out: string[]) =>
  execFileSync("ffmpeg", ["-v", "error", "-i", typeof input === "string" ? input : "pipe:0", ...out, "-f", "wav", "pipe:1"], {
    input: typeof input === "string" ? undefined : input,
    maxBuffer: 64 << 20,
  });
const wavSeconds = (wav: Buffer, rate: number) => (wav.length - 44) / (rate * 2);

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = join("spike", "out", `demo-twin-${stamp}`);
mkdirSync(outDir, { recursive: true });

// Образец — звук «оригинала» как есть (с акцентом). Расшифровку не передаём: так клон берёт тембр, а не акцент.
const sample = ff("public/demo/original.mp4", "-vn", "-ac", "1", "-ar", "22050");
const refUrl = await uploadMedia(sample, "voice.wav", "audio/wav");
const runs = await Promise.allSettled(Array.from({ length: N }, () => cloneSpeak(refUrl, TEXT, "en")));
const ok = runs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
console.log(`клон: ${ok.length} из ${N} вариантов`);
if (!ok.length) throw new Error("все варианты клона упали");

try {
  // Каждый вариант: оценщик приложения (слышен ли /w/) + общий судья (произношение и сходство с оригиналом).
  const wav16 = ok.map((c) => ff(c.data, "-ac", "1", "-ar", "16000"));
  const [judged, ...assessed] = await Promise.all([
    judgeTwins({ data: sample, mime: "audio/wav" }, ok as AudioPart[], TEXT),
    ...wav16.map((w) => openaiAssess(w, TEXT, wavSeconds(w, 16000))),
  ]);
  const rows = ok.map((c, i) => {
    const ws = assessed[i].words.flatMap((w) => w.phonemes.filter((p) => p.ipa === "w").map((p) => ({ word: w.text, score: p.score, heard: p.heard })));
    const clean = ws.every((p) => p.score >= 60 && (!p.heard || p.heard === "w"));
    writeFileSync(join(outDir, `candidate-${i + 1}.wav`), ff(c.data, "-ac", "1", "-ar", "24000"));
    return { i, clean, w: ws, pron: judged[i].pron, similarity: judged[i].similarity, assessPron: assessed[i].overall.pron };
  });
  for (const r of rows) {
    console.log(`вариант ${r.i + 1}: /w/ ${r.clean ? "чисто" : "НЕ чисто"} (${r.w.map((p) => `${p.word}:${p.score}${p.heard ? `→${p.heard}` : ""}`).join(" ")}), ` +
      `произношение ${r.pron}, сходство ${r.similarity}, оценщик ${r.assessPron}`);
  }
  // Сначала все /w/ чистые, среди них — самый похожий голос; при равенстве — лучшее произношение.
  const pool = rows.some((r) => r.clean) ? rows.filter((r) => r.clean) : rows;
  const best = pool.reduce((a, b) => (b.similarity > a.similarity || (b.similarity === a.similarity && b.pron > a.pron) ? b : a));
  console.log(`выбран вариант ${best.i + 1}`);

  writeFileSync("public/demo/twin.wav", ff(ok[best.i].data, "-ac", "1", "-ar", "22050"));  // частота как у остального демо
  // Слово для тренировки — тем же клоном, одна попытка.
  let wordOk = false;
  try {
    const word = await cloneSpeak(refUrl, "Wow.", "en");
    ok.push(word);
    writeFileSync("public/demo/word-wow.wav", ff(word.data, "-ac", "1", "-ar", "22050", "-af", "silenceremove=start_periods=1:start_threshold=-45dB,apad=pad_dur=0.3"));
    wordOk = true;
  } catch (e) {
    console.warn("слово Wow не получилось, оставляю прежнее", e);
  }
  const report = {
    text: TEXT,
    chosen: best.i + 1,
    score: best.pron,
    similarity: best.similarity,
    wClean: best.clean,
    wordWow: wordOk,
    candidates: rows,
    assessment: assessed[best.i],
  };
  writeFileSync("scripts/cat3d/twin-judge.json", JSON.stringify(report, null, 1));
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 1));
  console.log(`готово: public/demo/twin.wav, отчёт ${outDir}/report.json`);
} finally {
  await deleteTasks(ok.map((c) => c.id));
}
