import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { dict, isLang, type Lang } from "@/lib/i18n";
import { loadChallenge } from "@/lib/server/challenges";
import { codeLabel, isTypeCode, SPEAKING_TYPE_ON, typeTitle } from "@/lib/speakingTypes";

// Превью ссылки-вызова для Telegram/WhatsApp (ТЗ §5.7 S-5): кот типа автора, «Арман бросает вызов», балл, «Сможешь лучше?».
// По картинке на язык: /c/<id>/og/<ru|en|kk>; нужную выбирает generateMetadata страницы.
// Обычный обработчик, а не opengraph-image: с cacheComponents та конвенция пререндерится и не может читать вызов на лету.
// Рисуется на Vercel; вызов берётся у API, шрифт и коты — из src/assets (satori не читает WebP, поэтому PNG-копии).

const size = { width: 1200, height: 630 };

const ASSETS = join(process.cwd(), "src", "assets");
const font = (file: string) => readFile(join(ASSETS, "fonts", file));

/** Цвета градиентов семейств — те же, что у карточки типа (FAMILY_STYLE.hero). */
const HERO: Record<string, [string, string, string]> = {
  FA: ["#ffe2bf", "#ffc98f", "#ffab5e"],
  FM: ["#dcf7f4", "#a9ebe5", "#73d6cf"],
  PA: ["#f6efff", "#e3d2fd", "#c8acf8"],
  PM: ["#fff7d6", "#fde9a3", "#f8d468"],
};

async function catPng(code: string | undefined): Promise<string> {
  const file = code ? (code.length === 4 ? code : `family-${code.slice(0, 2)}`) : "family-FA";
  const buf = await readFile(join(ASSETS, "og-types", `${file}.png`));
  return `data:image/png;base64,${buf.toString("base64")}`;
}

export async function GET(_req: Request, ctx: RouteContext<"/c/[id]/og/[lang]">) {
  // Вызов читается из базы/API на каждый запрос: с cacheComponents без этого маршрут считается статичным и падает.
  await connection();
  const { id: challengeId, lang: langId } = await ctx.params;
  const lang: Lang = isLang(langId) ? langId : "ru";
  const t = dict(lang);
  const [black, extra, c] = await Promise.all([font("Nunito-Black.ttf"), font("Nunito-ExtraBold.ttf"), loadChallenge(challengeId)]);
  const type = c && SPEAKING_TYPE_ON && isTypeCode(c.speakingType) ? c.speakingType : undefined;
  const hero = HERO[type?.slice(0, 2) ?? "FA"] ?? HERO.FA;
  const cat = await catPng(type);
  const title = c ? t.challenge.title(c.name).replace("\n", " ") : "";
  // Длинный заголовок (имя, казахский текст) — мельче, чтобы влез в 2–3 строки.
  const titleSize = title.length <= 22 ? 74 : title.length <= 34 ? 62 : 52;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "linear-gradient(180deg, #1a9ff0 0%, #4cb6f7 50%, #7fd0fb 100%)",
          fontFamily: "Nunito",
          color: "#4a2511",
          padding: 40,
        }}
      >
        <div
          style={{
            display: "flex",
            flex: 1,
            borderRadius: 48,
            background: "#fdf5ea",
            boxShadow: "0 10px 0 #dccbb5",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: 430,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: `linear-gradient(180deg, ${hero[0]} 0%, ${hero[1]} 55%, ${hero[2]} 100%)`,
            }}
          >
            <img src={cat} alt="" width={360} height={360} style={{ objectFit: "contain" }} />
            {type && (
              <div style={{ display: "flex", marginTop: 4, padding: "8px 22px", borderRadius: 30, background: "rgba(255,255,255,0.8)", fontSize: 30, fontWeight: 900 }}>
                {`${typeTitle(type, lang)} · ${codeLabel(type)}`}
              </div>
            )}
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "44px 48px 40px", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 900 }}>
              <span style={{ color: "#ff6a0a" }}>Oki</span>
              <span style={{ width: 3, height: 34, background: "#eadfcf", margin: "0 14px" }} />
              <span>Fluent Twin</span>
            </div>
            {c ? (
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", fontSize: titleSize, fontWeight: 900, lineHeight: 1.05 }}>{title}</div>
                <div style={{ display: "flex", alignItems: "baseline", marginTop: 22 }}>
                  <span style={{ fontSize: 120, fontWeight: 900, color: "#ff6a0a", lineHeight: 1 }}>{c.score}</span>
                  <span style={{ fontSize: 52, fontWeight: 900, color: "#7a5440" }}>/100</span>
                  <span style={{ fontSize: 30, fontWeight: 800, color: "#7a5440", marginLeft: 20 }}>{t.common.pronunciation}</span>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", fontSize: 72, fontWeight: 900, lineHeight: 1.05 }}>Hear yourself fluent.</div>
            )}
            <div style={{ display: "flex" }}>
              <div
                style={{
                  display: "flex",
                  padding: "16px 40px",
                  borderRadius: 50,
                  background: "linear-gradient(180deg, #ff8a1f 0%, #ff6a0a 55%, #f45700 100%)",
                  boxShadow: "0 7px 0 #c84300",
                  color: "white",
                  fontSize: 40,
                  fontWeight: 900,
                }}
              >
                {c ? t.challenge.ask : t.challenge.open}
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Nunito", data: black, weight: 900, style: "normal" },
        { name: "Nunito", data: extra, weight: 800, style: "normal" },
      ],
      // Вызов живёт 30 дней и не меняется: кэш на CDN, но недолгий — истёкший вызов покажет общую картинку.
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    },
  );
}
