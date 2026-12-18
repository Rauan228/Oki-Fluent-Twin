// Тот же слепой набор, что и для Codex (scripts/lips/tongue_pack.py), но через модель OpenAI по API.
// Запуск: set -a; . ./.env.local; set +a
//   npx tsx scripts/lips/tongue_astra.mts spike/tongue spike/out/astra-tongue.json [low|medium] [youtube-ключ.json]
// Четвёртый аргумент — ключ набора, чтобы взять только пункты с крупным ртом (без GRID). Печатает фактическую стоимость.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, out, effort = "low", keyPath] = process.argv.slice(2);
const model = process.env.OPENAI_ASSESS_MODEL || "gpt-6.3-astra";
if (!process.env.OPENAI_API_KEY) throw new Error("Нужен OPENAI_API_KEY");

let ids = JSON.parse(readFileSync(join(dir, "items.json"), "utf8")) as string[];
if (keyPath) {
  const key = JSON.parse(readFileSync(keyPath, "utf8")) as Record<string, { source: string }>;
  ids = ids.filter((id) => key[id]?.source !== "grid");
}

const PROMPT = `The image shows 6 consecutive video frames (left to right, top to bottom, 40 ms apart) of one person's mouth while they produce ONE consonant: /θ/ or /ð/ (as in "think", "this"), /s/, /t/ or /f/.
1. tongue: is the TIP OF THE TONGUE visible between the teeth or pressed against the edge of the upper front teeth in at least one frame? "yes", "no", or "unsure" if the mouth is too small or blurry to tell.
2. sound: most likely consonant: "th", "s", "t", "f" (lower lip against upper teeth) or "unsure".
3. confidence 0-100. Judge only what is visible; do not guess.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tongue", "sound", "confidence"],
  properties: {
    tongue: { type: "string", enum: ["yes", "no", "unsure"] },
    sound: { type: "string", enum: ["th", "s", "t", "f", "unsure"] },
    confidence: { type: "integer" },
  },
};

const usage = { input: 0, output: 0 };
async function judge(id: string) {
  const png = readFileSync(join(dir, `${id}.png`)).toString("base64");
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      reasoning: { effort },
      input: [{ role: "user", content: [{ type: "input_image", image_url: `data:image/png;base64,${png}`, detail: "high" }, { type: "input_text", text: PROMPT }] }],
      text: { format: { type: "json_schema", name: "tongue", schema: SCHEMA, strict: true } },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`${id}: OpenAI ${res.status} ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { usage?: { input_tokens: number; output_tokens: number }; output?: { type: string; content?: { type: string; text?: string }[] }[] };
  usage.input += data.usage?.input_tokens ?? 0;
  usage.output += data.usage?.output_tokens ?? 0;
  const text = data.output?.find((o) => o.type === "message")?.content?.find((c) => c.type === "output_text")?.text;
  return JSON.parse(text ?? "{}");
}

const results: Record<string, unknown> = {};
const queue = [...ids];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        results[id] = await judge(id);
      } catch (e) {
        console.warn(String(e));
      }
    }
  }),
);
writeFileSync(out, JSON.stringify(results, null, 1));
// Цены gpt-6.3-astra: 8 $ / 40 $ за 1M токенов входа / выхода.
const cost = (usage.input * 8 + usage.output * 40) / 1e6;
console.log(`${Object.keys(results).length}/${ids.length} ответов → ${out}; токены ${usage.input} вход / ${usage.output} выход ≈ $${cost.toFixed(2)}`);
