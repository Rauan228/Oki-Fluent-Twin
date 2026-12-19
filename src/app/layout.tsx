import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CHALLENGE_ROLE_BOOT } from "@/lib/challengeLocal";
import { dict, LANG_BOOT } from "@/lib/i18n";
import { serverLang } from "@/lib/i18n/server";
import "./globals.css";

// cyrillic-ext — казахские ә ғ қ ң ө ү һ (і и ұ есть в cyrillic). Файл грузится, только когда такие буквы на странице.
const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["600", "700", "800", "900"],
  style: ["normal", "italic"],
});

const envSiteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);

/** Абсолютные og:image: адрес из env (Vercel), иначе хост запроса (VPS за nginx, локально). */
async function siteUrl(): Promise<string> {
  if (envSiteUrl) return envSiteUrl;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host || !/^[\w.-]+(:\d+)?$/.test(host)) return "http://localhost:3000";
  const proto = h.get("x-forwarded-proto") === "https" || !/^(localhost|127\.)/.test(host) ? "https" : "http";
  return `${proto}://${host}`;
}

// Описание — на языке посетителя (cookie → Accept-Language), заголовок — бренд.
export async function generateMetadata(): Promise<Metadata> {
  const t = dict(await serverLang());
  return {
    metadataBase: new URL(await siteUrl()),
    title: "Oki Fluent Twin",
    description: t.meta.description,
    openGraph: {
      title: "Oki Fluent Twin — Hear yourself fluent.",
      description: t.meta.ogDescription,
      images: ["/img/endcard.webp"],
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#1a9ff0",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Метаданные читают cookie: явный маркер «маршрут рендерится на запрос», страницы при этом остаются статической оболочкой.
async function RequestMarker() {
  await connection();
  return null;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  // lang и data-lang выставляет LANG_BOOT до отрисовки, отсюда suppressHydrationWarning.
  return (
    <html lang="ru" className={`${nunito.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: CHALLENGE_ROLE_BOOT }} />
      </head>
      <body className="min-h-full font-sans">
        {children}
        <Suspense fallback={null}>
          <RequestMarker />
        </Suspense>
      </body>
    </html>
  );
}
