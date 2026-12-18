// Плашки «● REC 00:0N» для экрана телефона (compose_lab.py): прозрачные PNG размером с экран, 14 штук (секунда × точка).
// Рисует headless Chromium шрифтом Nunito — тот же вид, что у плашек лендинга. Текстура в «экранных» координатах:
// compose_lab.py проецирует её в экран телефона в каждом кадре, так что REC едет и наклоняется вместе с телефоном.
// Запуск: node scripts/cat3d/rec_badge.mjs <папка> [секунд=7]
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const out = process.argv[2];
const seconds = Number(process.argv[3] || 7);
mkdirSync(out, { recursive: true });
const font = readFileSync(join(here, "fonts", "nunito-lat.woff2")).toString("base64");
export const TEX = { w: 540, h: 1000 }; // пропорция экрана ~0,54, запас ×3,6 под сглаживание

const html = (s, dot) => `<!doctype html><style>
@font-face{font-family:N;font-weight:200 1000;src:url(data:font/woff2;base64,${font})}
html,body{margin:0;background:transparent}
.b{position:absolute;left:34px;top:60px;display:flex;align-items:center;gap:14px;padding:15px 30px 15px 26px;border-radius:999px;
background:rgba(26,22,20,.75);color:#fff;font:800 54px/1 N,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.5px}
.d{width:34px;height:34px;border-radius:50%;background:#ff4d4d;opacity:${dot ? 1 : 0.18}}
</style><div class=b><i class=d></i><span>REC&nbsp;00:0${s}</span></div>`;

const b = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/chromium" });
const p = await b.newPage({ viewport: { width: TEX.w, height: TEX.h } });
for (let s = 0; s < seconds; s++) for (const dot of [1, 0]) {
  await p.setContent(html(s, dot));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(out, `rec_${s}_${dot}.png`), omitBackground: true });
}
await b.close();
