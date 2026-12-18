// Прогон записей через оценщик приложения (тот же код, что в /api/assess) — для сверки с ручной или независимой оценкой.
//
// Запуск:
//   set -a; . ./.env.local; set +a
//   npx tsx --conditions=react-server scripts/assess-samples.mts [--text "эталонный текст"] spike/samples/*.mp3
// По умолчанию эталон — абзац Speech Accent Archive. Нужны OPENAI_API_KEY и ffmpeg. ≈ 2 ¢ за запись.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { buildFindings, phonemeLabel } from "../src/lib/analysis";
import { TARGET_PHONEMES } from "../src/lib/phrases";
import { openaiAssess } from "../src/lib/server/openai";

const STELLA =
  "Please call Stella. Ask her to bring these things with her from the store: Six spoons of fresh snow peas, five thick slabs of blue cheese, and maybe a snack for her brother Bob. We also need a small plastic snake and a big toy frog for the kids. She can scoop these things into three red bags, and we will go meet her Wednesday at the train station.";

const args = process.argv.slice(2);
let text = STELLA;
const files: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--text") text = args[++i];
  else files.push(args[i]);
}
if (!process.env.OPENAI_API_KEY) throw new Error("Нужен OPENAI_API_KEY");
if (!files.length) throw new Error("Укажи файлы: spike/samples/*.mp3");

const toWav16 = (f: string) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "wav", "-"], { maxBuffer: 64 << 20 });

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = join("spike", "out", `samples-${stamp}`);
mkdirSync(out, { recursive: true });
const md: string[] = [`# Оценщик приложения — ${stamp}`, "", `Эталон: «${text}»`, ""];
const json: Record<string, unknown> = {};

for (const f of files) {
  const name = basename(f, extname(f));
  const wav = toWav16(f);
  const duration = (wav.length - 44) / 32000;
  const t = Date.now();
  const a = await openaiAssess(wav, text, duration);
  const findings = buildFindings(a, []);
  json[name] = { overall: a.overall, words: a.words, findings };
  const targets = a.words.flatMap((w) =>
    w.phonemes.filter((p) => TARGET_PHONEMES.includes(p.ipa)).map((p) => ({ word: w.text.replace(/[^A-Za-z']/g, ""), ...p })),
  );
  const wrong = targets.filter((p) => p.score < 60);
  console.log(`${name}: pron ${a.overall.pron}, ошибок в целевых звуках ${wrong.length}/${targets.length}, ${((Date.now() - t) / 1000).toFixed(1)} с`);
  md.push(
    `## ${name} (${duration.toFixed(1)} с)`,
    "",
    `Итог: произношение **${a.overall.pron}**, точность ${a.overall.accuracy}, беглость ${a.overall.fluency}, полнота ${a.overall.completeness}.`,
    "",
    `Целевые звуки: ошибок ${wrong.length} из ${targets.length}.`,
    "",
    "| Слово | Звук | Оценка | Услышано |",
    "|---|---|---|---|",
    ...targets.map((p) => `| ${p.word} | ${phonemeLabel(p.ipa)} | ${p.score}${p.score < 60 ? " ❌" : ""} | ${p.heard ? `/${p.heard}/` : "—"} |`),
    "",
    "Главные ошибки, как их покажет приложение:",
    "",
    ...findings.map((x, i) => `${i + 1}. ${phonemeLabel(x.phoneme)} в «${x.word}» — ${x.soundScore}/100. ${x.hint}`),
    "",
    `Слабые слова: ${a.words.filter((w) => w.score < 60).map((w) => `${w.text} (${w.score})`).join(", ") || "нет"}.`,
    "",
  );
}

writeFileSync(join(out, "report.md"), md.join("\n"));
writeFileSync(join(out, "result.json"), JSON.stringify(json, null, 2));
console.log(`Готово: ${out}/report.md`);
