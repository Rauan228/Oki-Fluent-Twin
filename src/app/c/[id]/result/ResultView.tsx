"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FamilyCat } from "@/components/type/TypeCard";
import { Btn, Card, Icon, Screen, Spinner } from "@/components/ui";
import { phonemeLabel } from "@/lib/analysis";
import { useLang } from "@/lib/client/lang";
import { apiUrl } from "@/lib/client/pipeline";
import { useFlow } from "@/lib/client/store";
import { PHRASES } from "@/lib/phrases";
import { codeLabel, isTypeCode, pairLine, SPEAKING_TYPE_ON, typeTitle } from "@/lib/speakingTypes";
import { dict } from "@/lib/i18n";
import type { Challenge } from "@/lib/types";

// Сравнение результатов челленджа (ТЗ §5.7 S-4).
export function ResultView({ id }: { id: string }) {
  const router = useRouter();
  const lang = useLang();
  const t = dict(lang);
  const stored = useFlow((s) => s.challenge);
  const myScore = useFlow((s) => s.assess.data?.overall.pron);
  const myHard = useFlow((s) => s.findings[0]?.phoneme);
  const myType = useFlow((s) => (SPEAKING_TYPE_ON ? s.speakingType?.code : undefined));
  const [challenge, setChallenge] = useState<Challenge | null>(stored?.id === id ? stored : null);

  useEffect(() => {
    if (challenge) return;
    fetch(apiUrl(`/api/challenge/${id}`))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setChallenge)
      .catch(() => router.replace(`/c/${id}`));
  }, [challenge, id, router]);

  useEffect(() => {
    if (myScore === undefined) router.replace(`/c/${id}`);
  }, [myScore, id, router]);

  if (!challenge || myScore === undefined) {
    return (
      <Screen back="/" title={t.result.title}>
        <div className="grid flex-1 place-items-center text-white"><Spinner className="size-10" /></div>
      </Screen>
    );
  }

  const phrase = PHRASES[challenge.phraseId].text.split(/(?<=[.!?])\s/)[0];
  const win = myScore >= challenge.score;
  const theirType = SPEAKING_TYPE_ON && isTypeCode(challenge.speakingType) ? challenge.speakingType : undefined;
  const pair = theirType && myType ? pairLine(theirType, myType, lang) : null;
  const share = async () => {
    const text = (win ? t.result.winText : t.result.loseText)(challenge.name, myScore, challenge.score);
    const url = `${window.location.origin}/c/${challenge.id}?lang=${lang}`;
    try {
      if (navigator.share) await navigator.share({ title: "Oki Fluent Twin", text, url });
      else await navigator.clipboard.writeText(`${text} ${url}`);
    } catch {
      /* закрыли меню */
    }
  };

  return (
    <Screen back="/analysis" title={t.result.title}>
      <Card className="p-3">
        <p className="py-2 text-center text-[26px] font-black">{t.common.pronunciation}</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: "them", name: challenge.name, score: challenge.score, hard: challenge.hardPhoneme, img: "/img/tile-friend.webp", type: theirType },
            { id: "me", name: t.common.you, score: myScore, hard: myHard, img: "/img/tile-me.webp", type: myType },
          ].map((p) => (
            <div key={p.id} className="rounded-[22px] bg-cream-2 pb-3 text-center">
              <img src={p.img} alt="" className="aspect-[368/413] w-full rounded-[22px] object-cover" />
              <p className="mt-2 text-[22px] font-black">{p.name}</p>
              <p className="mx-2 mt-1 rounded-full bg-[#f1e0c8] py-1.5 text-[22px] font-black">{t.common.outOf100(p.score)}</p>
              {p.hard && <p className="mt-2 text-[15px] font-bold">{t.result.hardSound(phonemeLabel(p.hard))}</p>}
              {p.type && (
                <div className="mx-2 mt-2 flex items-center gap-2 rounded-2xl bg-cream px-2 py-1.5 text-left">
                  <FamilyCat code={p.type} className="size-12 rounded-2xl" />
                  <span className="min-w-0 text-[13px] font-black leading-tight">
                    {typeTitle(p.type, lang)}
                    <br />
                    <span className="text-ink-soft">{codeLabel(p.type)}</span>
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-3 rounded-[22px] bg-cream-2 px-4 py-3">
          <img src="/img/lips.webp" alt="" className="w-14" />
          <span className="h-8 w-[2px] bg-line" />
          <span lang="en" className="text-[17px] font-extrabold">{phrase}</span>
        </div>
        {pair && (
          <div className="mt-2 rounded-[22px] bg-lilac px-4 py-3 text-center" data-testid="type-pair">
            <p className="text-[19px] font-black">{t.result.match(pair.same, pair.total)}</p>
            <p className="mt-1 text-[15px] font-bold leading-snug">{pair.line}</p>
          </div>
        )}
      </Card>
      <p className="title-shadow text-center text-[20px] font-extrabold text-white">{win ? t.result.win : t.result.lose}</p>
      <Btn onClick={share} className="!px-5" icon={<Icon name="share" className="size-7" />}>{t.result.share}</Btn>
      <Btn variant="soft" size="md" className="mx-auto !w-[86%]" onClick={() => router.push("/")}>{t.result.home}</Btn>
    </Screen>
  );
}
