import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadChallenge } from "@/lib/server/challenges";
import { AcceptChallenge } from "./AcceptChallenge";

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const c = await loadChallenge(id);
  if (!c) return { title: "Oki Fluent Twin" };
  return {
    title: `${c.name} бросает вызов — Oki Fluent Twin`,
    description: `${c.score} из 100 за произношение. Прочитай ту же фразу и сравни результат.`,
    openGraph: { images: ["/img/tile-challenge.webp"] },
  };
}

// Страница челленджа (ТЗ §4.2): данные из KV, поэтому рендер на каждый запрос внутри Suspense.
export default function ChallengePage({ params }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <ChallengeLoader params={params} />
    </Suspense>
  );
}

async function ChallengeLoader({ params }: { params: Promise<{ id: string }> }) {
  // Данные из KV живые: явно уходим в рендер на запрос.
  await connection();
  const { id } = await params;
  const challenge = await loadChallenge(id);
  if (!challenge) notFound();
  return <AcceptChallenge challenge={challenge} />;
}
