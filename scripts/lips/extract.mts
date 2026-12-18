// Стенд губ, шаг 1: видео → кадры LipFrame тем же кодом, что в приложении (MediaPipe + src/lib/lipFeatures.ts),
// в headless Chromium. Видео и кадры лежат вне репозитория, в ~/oki-lipdata.
//
// Запуск (нужны /usr/bin/chromium, ffprobe и playwright-core — в проекте или в ~/oki-lipdata/node_modules):
//   npx tsx scripts/lips/extract.mts [--crops] [--force] [--jobs=4] [--gpu] [id ...]
// По умолчанию MediaPipe на CPU (в headless GPU эмулируется); --gpu — как в браузере телефона, сначала GPU.
// Без id — все ~/oki-lipdata/clips/*.mp4. Результат: ~/oki-lipdata/frames/<id>.json,
// с --crops ещё вырезки рта ~/oki-lipdata/crops/<id>.json (для разметки и подбора порогов).

import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createRequire } from "node:module";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = process.env.LIPDATA ?? join(homedir(), "oki-lipdata");
const CLIPS = join(DATA, "clips");
const args = process.argv.slice(2);
const crops = args.includes("--crops");
const force = args.includes("--force");
let ids = args.filter((a) => !a.startsWith("--"));
if (!ids.length) ids = readdirSync(CLIPS).filter((f) => f.endsWith(".mp4")).map((f) => f.slice(0, -4));

const TYPES: Record<string, string> = { ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".html": "text/html", ".mp4": "video/mp4", ".webm": "video/webm" };

// Модули src/lib отдаём браузеру, просто сняв типы TypeScript.
function transpile(file: string) {
  const out = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return out.outputText.replace(/from "\.\/([\w-]+)"/g, 'from "./$1.js"');
}

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  let file: string | null = null;
  if (url === "/") file = join(ROOT, "scripts/lips/page.html");
  else if (url.startsWith("/mp/")) file = join(ROOT, "node_modules/@mediapipe/tasks-vision", url.slice(4));
  else if (url.startsWith("/mediapipe/")) file = join(ROOT, "public", url);
  else if (url.startsWith("/clips/")) file = join(CLIPS, url.slice(7));
  else if (url.startsWith("/lib/")) {
    const src = join(ROOT, "src/lib", url.slice(5).replace(/\.js$/, ".ts"));
    if (existsSync(src)) {
      res.writeHead(200, { "Content-Type": "text/javascript" });
      res.end(transpile(src));
      return;
    }
  }
  if (!file || !existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  const size = statSync(file).size;
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  // Range нужен, чтобы видео перематывалось.
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
  if (m) {
    const a = +m[1],
      b = m[2] ? +m[2] : size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${size}`, "Content-Length": b - a + 1, "Accept-Ranges": "bytes" });
    createReadStream(file, { start: a, end: b }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    createReadStream(file).pipe(res);
  }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;

// playwright-core не в зависимостях проекта: берём из проекта, если стоит, иначе из папки данных.
interface Page {
  goto(url: string): Promise<unknown>;
  waitForFunction(expr: string): Promise<unknown>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  on(event: "pageerror", cb: (e: Error) => void): void;
}
interface Pw {
  chromium: { launch(o: { executablePath: string; args: string[] }): Promise<{ newPage(): Promise<Page>; close(): Promise<void> }> };
}
function loadPlaywright(): Pw {
  for (const base of [ROOT, DATA]) {
    try {
      return createRequire(join(base, "package.json"))("playwright-core") as Pw;
    } catch {
      /* следующий */
    }
  }
  throw new Error("Нет playwright-core: npm i --prefix ~/oki-lipdata playwright-core");
}
const pw = loadPlaywright();
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", args: ["--autoplay-policy=no-user-gesture-required"] });
mkdirSync(join(DATA, "frames"), { recursive: true });
if (crops) mkdirSync(join(DATA, "crops"), { recursive: true });
const jobsArg = args.find((a) => a.startsWith("--jobs="));
const jobs = jobsArg ? Number(jobsArg.slice(7)) : 4;
const queue = [...ids];
await Promise.all(Array.from({ length: jobs }, () => worker()));
await browser.close();
server.close();

async function worker() {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("pageerror:", e.message));
  await page.goto(`http://127.0.0.1:${port}/${args.includes("--gpu") ? "" : "?cpu"}`);
  await page.waitForFunction("window.ready === true");
  for (let id = queue.shift(); id; id = queue.shift()) await one(page, id);
}

async function one(page: Page, id: string) {
  const out = join(DATA, "frames", `${id}.json`);
  if (!force && existsSync(out) && (!crops || existsSync(join(DATA, "crops", `${id}.json`)))) return;
  const rate = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", join(CLIPS, `${id}.mp4`)]).toString().trim();
  const [a, b] = rate.split("/").map(Number);
  const fps = b ? a / b : a;
  const t = Date.now();
  type Run = (u: string, f: number, c: boolean) => Promise<unknown>;
  const arg: [string, number, boolean] = [`/clips/${id}.mp4`, fps, crops];
  const r = (await page.evaluate(([u, f, c]: [string, number, boolean]) => (window as unknown as { runClip: Run }).runClip(u, f, c), arg)) as {
    frames: unknown[];
    crops: unknown[];
    width: number;
    height: number;
    delegate: string;
  };
  writeFileSync(out, JSON.stringify({ id, fps, width: r.width, height: r.height, delegate: r.delegate, frames: r.frames }));
  if (crops) writeFileSync(join(DATA, "crops", `${id}.json`), JSON.stringify(r.crops));
  console.log(`${id}: ${r.frames.length} кадров с лицом, ${r.width}×${r.height}, ${fps} fps, ${r.delegate}, ${((Date.now() - t) / 1000).toFixed(1)} с`);
}
