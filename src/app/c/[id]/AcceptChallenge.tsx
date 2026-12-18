"use client";

import { useRouter } from "next/navigation";
import { TypePlate } from "@/components/type/TypeCard";
import { Btn, Card, Icon, Screen } from "@/components/ui";
import { useLang } from "@/lib/client/lang";
import { track } from "@/lib/client/track";
import { dict, localizeDna } from "@/lib/i18n";
import { isTypeCode, SPEAKING_TYPE_ON } from "@/lib/speakingTypes";
import { flow } from "@/lib/client/store";
import type { Challenge } from "@/lib/types";

export function AcceptChallenge({ challenge }: { challenge: Challenge }) {
  const router = useRouter();
  const lang = useLang();
  const t = dict(lang);
  const dna = challenge.accentDna && localizeDna(challenge.accentDna, lang);
  const type = SPEAKING_TYPE_ON && isTypeCode(challenge.speakingType) ? challenge.speakingType : undefined;
  const accept = () => {
    track("challenge_accepted", { inviterCode: type });
    flow.resetResults({ mode: "live", challenge, phraseId: challenge.phraseId });
    router.push("/start");
  };
  return (
    <Screen back="/" title={t.challenge.title(challenge.name)}>
      <Card className="p-3">
        <div className="relative overflow-hidden rounded-[22px] bg-teal">
          <img src={challenge.preview ?? "/img/tile-challenge.webp"} alt="" className="aspect-[722/420] w-full object-cover" />
          <span className="absolute left-1/2 top-1/2 grid size-[68px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-cream text-orange shadow-[0_5px_0_#dccbb5]">
            <Icon name="play" className="size-9" />
          </span>
        </div>
        <p className="mt-3 text-center text-[30px] font-black">{challenge.name}</p>
        <div className="mt-2 rounded-[22px] bg-cream-2 py-3 text-center">
          <p className="text-[40px] font-black leading-none">{t.common.outOf100(challenge.score)}</p>
          <p className="mt-1 text-[18px] font-bold text-ink-soft">{t.common.pronunciation}</p>
        </div>
        {dna && (
          <div className="mt-2 rounded-[22px] bg-lilac py-3 text-center">
            <p className="text-[22px] font-extrabold text-lilac-ink">Accent DNA</p>
            <p className="text-[19px] font-extrabold">{dna.regions.map((r) => `${r.name} ${r.pct}%`).join(" · ")}</p>
          </div>
        )}
        {type && (
          <div className="mt-2">
            <TypePlate code={type} caption={t.challenge.typeCaption(challenge.name)} />
          </div>
        )}
        <p className="mt-2 text-center text-[14px] font-semibold text-ink-soft">{t.common.forFun}</p>
      </Card>
      <p className="title-shadow whitespace-pre-line text-center text-[21px] font-extrabold leading-snug text-white">{type ? t.challenge.callType : t.challenge.call}</p>
      <Btn onClick={accept}>{t.challenge.accept}</Btn>
    </Screen>
  );
}
