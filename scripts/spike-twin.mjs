#!/usr/bin/env node
// Этап 0 (ТЗ §11): какой способ даёт голос двойника без акцента, но узнаваемый.
//   A — Qwen3 voice clone С расшифровкой образца (копирует и акцент);
//   B — Qwen3 voice clone БЕЗ расшифровки (берёт в основном тембр) — так работает приложение;
//   C — OmniVoice voice clone (быстрый, поддерживает турецкий).
// Каждый вариант слушает gpt-6.3-astra рядом с оригиналом: произношение, сколько /w/ настоящие, сходство голоса.
//
// Запуск:
//   node --env-file=.env.local scripts/spike-twin.mjs [--phrase wv|th] spike/samples/*.m4a
// Нужно: WAVESPEED_API_KEY, OPENAI_API_KEY, ffmpeg в PATH. Стоимость ≈ 0,05 $ на запись.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";

const PHRASES = {
  wv: "Wow, what a wonderful view. We were very well.",
  th: "I think this Thursday is the third.",
};
const WS = process.env.WAVESPEED_API_KEY;
const OA = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_ASSESS_MODEL || "gpt-6.3-astra";
const H = { Authorization: `Bearer ${WS}`, "Content-Type": "application/json" };

const args = process.argv.slice(2);
let phraseId = "wv";
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--phrase") phraseId = args[++i];
  else files.push(args[i]);
}
const text = PHRASES[phraseId];
if (!WS || !OA) fail("Нужны WAVESPEED_API_KEY и OPENAI_API_KEY в .env.local (см. .env.example).");
if (!text) fail(`Неизвестная фраза ${phraseId}`);
if (!files.length) fail("Укажи записи: spike/samples/имя.m4a (каждый читает фразу, 5–20 с).");

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const toWav = (input) => execFileSync("ffmpeg", ["-v", "error", "-i", input, "-ac", "1", "-ar", "24000", "-f", "wav", "-"], { maxBuffer: 64 << 20 });

async function upload(buf, name, type) {
  const r = await (await fetch("https://api.wavespeed.ai/api/v3/media/uploads", { method: "POST", headers: H, body: JSON.stringify({ filename: name, size: buf.length, content_type: type }) })).json();
  if (!r.data) throw new Error(`upload: ${JSON.stringify(r)}`);
  const put = await fetch(r.data.upload.url, { method: "PUT", headers: r.data.upload.headers ?? {}, body: buf });
  if (!put.ok) throw new Error(`put ${put.status}`);
  return r.data.download_url;
}

async function run(model, body) {
  const t = Date.now();
  const s = await (await fetch(`https://api.wavespeed.ai/api/v3/${model}`, { method: "POST", headers: H, body: JSON.stringify(body) })).json();
  if (!s.data?.id) throw new Error(`${model}: ${JSON.stringify(s)}`);
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const g = await (await fetch(`https://api.wavespeed.ai/api/v3/predictions/${s.data.id}/result`, { headers: H })).json();
    if (g.data?.status === "completed") {
      const res = await fetch(g.data.outputs[0]);
      const data = Buffer.from(await res.arrayBuffer());
      await fetch("https://api.wavespeed.ai/api/v3/predictions/delete", { method: "POST", headers: H, body: JSON.stringify({ ids: [s.data.id] }) });
      return { data, mime: "audio/mpeg", ms: Date.now() - t };
    }
    if (["failed", "cancelled", "timeout", "deleted"].includes(g.data?.status)) throw new Error(`${model}: ${g.data.error}`);
  }
}

async function judge(original, cand) {
  const du = (a) => `data:${a.mime};base64,${a.data.toString("base64")}`;
  const targets = phraseId === "wv" ? "/w/" : "/θ/ and /ð/";
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["pron", "targets_ok", "same_speaker", "notes"],
    properties: { pron: { type: "integer" }, targets_ok: { type: "integer" }, same_speaker: { type: "integer" }, notes: { type: "string" } },
  };
  const r = await (
    await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${OA}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        reasoning: { effort: "low" },
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Audio A (original speaker):" },
              { type: "input_audio", audio_url: du(original) },
              { type: "input_text", text: "Audio B (candidate):" },
              { type: "input_audio", audio_url: du(cand) },
              {
                type: "input_text",
                text: `Both read "${text}". Rate audio B: pron = native-likeness of its General American pronunciation 0-100; targets_ok = percent of the ${targets} sounds in B that are pronounced correctly; same_speaker = how likely B has the same voice identity as A, 0-100; notes = one short sentence.`,
              },
            ],
          },
        ],
        text: { format: { type: "json_schema", name: "judge", schema, strict: true } },
      }),
    })
  ).json();
  return JSON.parse(r.output.find((o) => o.type === "message").content[0].text);
}

const VARIANTS = {
  A: (ref) => run("wavespeed-ai/qwen3-tts/voice-clone", { audio: ref, text, reference_text: text, language: "English" }),
  B: (ref) => run("wavespeed-ai/qwen3-tts/voice-clone", { audio: ref, text, language: "English" }),
  C: (ref) => run("wavespeed-ai/omnivoice/voice-clone", { audio: ref, text }),
};

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = join("spike", "out", stamp);
mkdirSync(out, { recursive: true });
const rows = [];
const blind = [];
for (const f of files) {
  const name = basename(f, extname(f));
  console.log(`→ ${name}`);
  const wav = toWav(f);
  const original = { data: wav, mime: "audio/wav" };
  const ref = await upload(wav, `${name}.wav`, "audio/wav");
  const self = await judge(original, original).catch(() => null);
  rows.push(`| ${name} | оригинал | ${self?.pron ?? "—"} | ${self?.targets_ok ?? "—"} | — | — | ${self?.notes ?? ""} |`);
  const clips = [];
  for (const [key, make] of Object.entries(VARIANTS)) {
    try {
      const a = await make(ref);
      writeFileSync(join(out, `${name}-${key}.mp3`), a.data);
      const j = await judge(original, a);
      rows.push(`| ${name} | ${key} | ${j.pron} | ${j.targets_ok} | ${j.same_speaker} | ${(a.ms / 1000).toFixed(1)} с | ${j.notes} |`);
      clips.push({ key, a });
      console.log(`  ${key}: pron ${j.pron}, targets ${j.targets_ok}%, same ${j.same_speaker}`);
    } catch (e) {
      rows.push(`| ${name} | ${key} | ошибка | | | | ${String(e).slice(0, 80)} |`);
    }
  }
  // Слепой тест: варианты в случайном порядке, ключ — в report.md.
  const shuffled = clips.sort(() => Math.random() - 0.5);
  blind.push({ name, original: wav, clips: shuffled });
  rows.push(`|  | порядок в слепом тесте | ${shuffled.map((c) => c.key).join(", ")} | | | | |`);
}

writeFileSync(
  join(out, "report.md"),
  `# Этап 0 — ${stamp}\n\nФраза: «${text}»\n\n| Запись | Вариант | Произношение | Целевые звуки, % | Сходство голоса | Время | Комментарий модели |\n|---|---|---|---|---|---|---|\n${rows.join("\n")}\n\nA — Qwen3 с расшифровкой образца, B — Qwen3 без расшифровки (как в приложении), C — OmniVoice.\nКритерий ТЗ §13 п.3: «звучит как носитель» хотя бы у 2 из 3 слушателей, и голос узнаётся.\n`,
);
const audio = (buf, mime) => `<audio controls src="data:${mime};base64,${buf.toString("base64")}"></audio>`;
writeFileSync(
  join(out, "blind-test.html"),
  `<!doctype html><meta charset="utf-8"><title>Слепой тест двойника</title><body style="font-family:system-ui;max-width:720px;margin:24px auto;padding:0 16px">
<h1>Слепой тест</h1><p>Для каждого человека: какой вариант звучит как носитель и при этом тем же голосом?</p>
${blind
  .map(
    (b) => `<h2>${b.name}</h2><p>Оригинал: ${audio(b.original, "audio/wav")}</p>${b.clips.map((c, i) => `<p>Вариант ${i + 1}: ${audio(c.a.data, c.a.mime)}</p>`).join("")}`,
  )
  .join("")}</body>`,
);
console.log(`Готово: ${out}/report.md и blind-test.html`);
