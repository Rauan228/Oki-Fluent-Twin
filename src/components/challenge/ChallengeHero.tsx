"use client";

import type { ReactNode } from "react";
import { useLang, useT } from "@/lib/client/lang";
import { localizeDna } from "@/lib/i18n";
import { codeLabel, familyOf, isTypeCode, SPEAKING_TYPE_ON, typeArt, typeTitle } from "@/lib/speakingTypes";
import type { Challenge } from "@/lib/types";

/** Тип автора для показа: выключенная фича или старая ссылка без типа — нет. */
export function challengeType(c: Pick<Challenge, "speakingType">): string | undefined {
  return SPEAKING_TYPE_ON && isTypeCode(c.speakingType) ? c.speakingType : undefined;
}

/**
 * Шапка вызова: кот Speaking Type автора на градиенте семейства (без типа — кот Oki), имя и балл.
 * Честная картинка вместо «превью ролика»: видео и лицо автора на сервер не уходят.
 */
export function ChallengeHero({ challenge, heading, pill, children }: { challenge: Challenge; heading: ReactNode; pill?: ReactNode; children?: ReactNode }) {
  const lang = useLang();
  const t = useT();
  const type = challengeType(challenge);
  const fam = type ? familyOf(type, lang) : undefined;
  const dna = challenge.accentDna && localizeDna(challenge.accentDna, lang);
  return (
    <section className="card overflow-hidden !p-0" data-testid="challenge-hero">
      <div className={`relative bg-gradient-to-b ${fam?.hero ?? "from-[#dcf7f4] via-[#a9ebe5] to-[#73d6cf]"} px-5 pb-5 pt-4 text-center`}>
        <div className="flex min-h-8 flex-wrap items-center justify-center gap-2">
          {pill}
          {challenge.demo && (
            <span className="rounded-full border border-dashed border-orange-deep/50 bg-butter/90 px-3 py-0.5 text-[12px] font-bold text-orange-deep">{t.challenge.demoBadge}</span>
          )}
        </div>
        <div className="relative mx-auto mt-1 size-[164px]">
          <span aria-hidden className="absolute inset-[12%] rounded-full bg-white/50 blur-xl" />
          {type ? (
            <img src={typeArt(type)} alt="" className="relative size-full object-contain drop-shadow-[0_10px_14px_rgb(120_60_0/0.25)]" />
          ) : (
            <img src="/img/tile-friend.webp" alt="" className="relative size-full rounded-full object-cover" />
          )}
        </div>
        <h1 className="relative mt-1 whitespace-pre-line text-[28px] font-black leading-[1.08] [overflow-wrap:anywhere] first-line:text-[34px]">{heading}</h1>
      </div>
      <div className="flex flex-col gap-2 px-3 pb-3 pt-3">
        <div className="flex items-stretch gap-2">
          <div className="min-w-0 flex-1 rounded-[22px] bg-cream-2 px-3 py-2.5 text-center">
            <p className="text-[34px] font-black leading-none text-orange" data-testid="challenge-score">{challenge.score}<span className="text-[20px] text-ink-soft">/100</span></p>
            <p className="mt-1 text-[14px] font-bold text-ink-soft">{t.common.pronunciation}</p>
          </div>
          {type && fam && (
            <div className={`min-w-0 flex-1 rounded-[22px] bg-gradient-to-br ${fam.hero} px-3 py-2.5 text-center`}>
              <p className="text-[12px] font-black uppercase tracking-wide text-ink-soft">Speaking Type</p>
              <p className="text-[19px] font-black leading-tight">{typeTitle(type, lang)}</p>
              <p className="text-[14px] font-black text-ink-soft">{codeLabel(type)}</p>
            </div>
          )}
        </div>
        {dna && (
          <p className="rounded-[22px] bg-lilac px-3 py-2 text-center text-[15px] font-extrabold">
            <span className="text-lilac-ink">Accent DNA</span> · {dna.regions.map((r) => `${r.name} ${r.pct}%`).join(" · ")}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}
