import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LangProvider } from "@/lib/client/lang";
import { dict } from "@/lib/i18n";
import { serverLang } from "@/lib/i18n/server";
import { loadChallenge } from "@/lib/server/challenges";
import { ChallengeMissing } from "./ChallengeMissing";
import { ChallengeView } from "./ChallengeView";

// Язык друга: его сохранённый выбор → ?lang= автора (подсказка) → Accept-Language. Бот мессенджера cookie не шлёт,
// поэтому превью приходит на языке автора.
export async function generateMetadata({ params, searchParams }: PageProps<"/c/[id]">): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const lang = await serverLang((await searchParams).lang);
  const t = dict(lang);
  const c = await loadChallenge(id);
  if (!c) return { title: `${t.challenge.missingTitle} — Oki Fluent Twin`, robots: { index: false } };
  const title = t.meta.challengeTitle(c.name);
  const description = t.meta.challengeDescription(c.score);
  // Картинка нужного языка из opengraph-image.tsx (generateImageMetadata: ru/en/kk). Абсолютный адрес — от metadataBase.
  const image = { url: `/c/${encodeURIComponent(id)}/opengraph-image/${lang}`, width: 1200, height: 630, alt: title, type: "image/png" };
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, images: [image], type: "website", url: `/c/${encodeURIComponent(id)}` },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

// Страница челленджа (ТЗ §4.2): данные живые (база API), поэтому рендер на каждый запрос внутри Suspense.
export default function ChallengePage({ params, searchParams }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <ChallengeLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChallengeLoader({ params, searchParams }: Pick<PageProps<"/c/[id]">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const challenge = await loadChallenge(id);
  // Страница рендерится на запрос — сразу на языке друга, без перерисовки после гидратации.
  const lang = await serverLang((await searchParams).lang);
  return (
    <LangProvider lang={lang}>
      {challenge ? (
        <ChallengeView challenge={challenge} />
      ) : (
        <ChallengeMissing />
      )}
    </LangProvider>
  );
}
