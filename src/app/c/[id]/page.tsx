import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LangProvider } from "@/lib/client/lang";
import { dict } from "@/lib/i18n";
import { serverLang } from "@/lib/i18n/server";
import { loadChallenge } from "@/lib/server/challenges";
import { AcceptChallenge } from "./AcceptChallenge";

// Язык друга: его сохранённый выбор → ?lang= автора (подсказка) → Accept-Language.
export async function generateMetadata({ params, searchParams }: PageProps<"/c/[id]">): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const t = dict(await serverLang((await searchParams).lang));
  const c = await loadChallenge(id);
  if (!c) return { title: "Oki Fluent Twin" };
  return {
    title: t.meta.challengeTitle(c.name),
    description: t.meta.challengeDescription(c.score),
    openGraph: { images: ["/img/tile-challenge.webp"] },
  };
}

// Страница челленджа (ТЗ §4.2): данные из KV, поэтому рендер на каждый запрос внутри Suspense.
export default function ChallengePage({ params, searchParams }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <ChallengeLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChallengeLoader({ params, searchParams }: Pick<PageProps<"/c/[id]">, "params" | "searchParams">) {
  // Данные из KV живые: явно уходим в рендер на запрос.
  await connection();
  const { id } = await params;
  const challenge = await loadChallenge(id);
  if (!challenge) notFound();
  // Страница рендерится на запрос — сразу на языке друга, без перерисовки после гидратации.
  const lang = await serverLang((await searchParams).lang);
  return (
    <LangProvider lang={lang}>
      <AcceptChallenge challenge={challenge} />
    </LangProvider>
  );
}
