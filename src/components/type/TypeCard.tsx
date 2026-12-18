"use client";

import { useState } from "react";
import { Icon } from "@/components/ui";
import { useLang, useT } from "@/lib/client/lang";
import { track } from "@/lib/client/track";
import { codeLabel, familyOf, typeInfo, typeTitle } from "@/lib/speakingTypes";
import type { AccentDna, SpeakingType } from "@/lib/types";

// Карточка Speaking Type (docs/LEARNING-TYPE.md §5.2): плитки букв, кот семейства, «Почему так», тип × акцент.

export function FamilyCat({ code, className = "" }: { code: string; className?: string }) {
  const fam = familyOf(code);
  return (
    <div className={`${fam.bg} shrink-0 overflow-hidden ${className}`}>
      <img src={fam.img} alt="" className="size-full object-cover object-top" />
    </div>
  );
}

export function TypeTiles({ type }: { type: SpeakingType }) {
  const t = useT();
  const fam = familyOf(type.code);
  return (
    <div className="grid grid-cols-4 gap-2">
      {type.axes.map((a, i) => {
        const hidden = type.partial && a.axis === "tone";
        return (
          <div key={a.axis} className="flex flex-col items-center gap-1">
            {hidden ? (
              <span className="grid aspect-square w-full place-items-center rounded-2xl border-[3px] border-dashed border-line bg-cream-2 text-[30px] font-black text-ink-soft">?</span>
            ) : (
              <span
                className={`type-flip grid aspect-square w-full place-items-center rounded-2xl text-[32px] font-black shadow-[0_4px_0_rgb(0_0_0/0.12)] ${fam.tile}`}
                style={{ animationDelay: `${i * 120}ms` }}
              >
                {a.letter}
              </span>
            )}
            <span className="text-center text-[12px] font-extrabold leading-tight text-ink-soft">{hidden ? t.type.axes.tone : t.type.letters[a.letter]}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TypeCard({ type, dna }: { type: SpeakingType; dna?: AccentDna }) {
  const [why, setWhy] = useState(false);
  const lang = useLang();
  const t = useT();
  const fam = familyOf(type.code, lang);
  const info = type.partial ? undefined : typeInfo(type.code, lang);
  const title = typeTitle(type.code, lang);
  const gap = type.axes.find((a) => a.gap && !(type.partial && a.axis === "tone"))?.gap;
  const region = dna?.regions[0];
  return (
    <div className={`card border-2 ${fam.border} px-5 py-4`} data-testid="type-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-cream-2 px-4 py-1 text-[19px] font-extrabold">Speaking Type</span>
          <p className="mt-3 text-[26px] font-black leading-tight">{title}</p>
          <p className="text-[17px] font-extrabold tracking-wider text-ink-soft">{codeLabel(type.code)}</p>
        </div>
        <FamilyCat code={type.code} className="size-[84px] rounded-[22px]" />
      </div>
      <div className="mt-3">
        <TypeTiles type={type} />
      </div>
      <p className="mt-3 text-[16px] font-bold leading-snug">{info?.about ?? fam.about}</p>
      {gap && <p className="mt-2 rounded-2xl bg-butter px-3 py-2 text-[15px] font-extrabold leading-snug">{gap}</p>}
      {info && (
        <div className="mt-2 grid gap-1 text-[15px] font-bold leading-snug">
          <p><span className="font-black">{t.type.card.strengthLabel}</span> {info.strength}</p>
          <p><span className="font-black">{t.type.card.practiceLabel}</span> {info.practice}</p>
        </div>
      )}
      {type.badges.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {type.badges.map((b) => (
            <span key={b.id} className="rounded-full bg-cream-2 px-3 py-1 text-[13px] font-extrabold">{b.text}</span>
          ))}
        </div>
      )}
      {region && (
        <p className="mt-2 text-[15px] font-extrabold leading-snug">
          {t.type.card.typeAccent(title, region.name, region.pct)}
          {dna?.enemy ? t.type.card.typeAccentEnemy(dna.enemy) : ""}
        </p>
      )}
      <button
        onClick={() => {
          if (!why) track("type_why_opened", { code: type.code });
          setWhy((v) => !v);
        }}
        aria-expanded={why}
        className="mt-2 flex min-h-11 items-center gap-1.5 text-[16px] font-extrabold text-orange"
      >
        <span className={`inline-block transition-transform ${why ? "rotate-90" : ""}`}>▸</span> {t.type.card.why}
      </button>
      {why && (
        <ul className="grid gap-1.5">
          {type.axes
            .filter((a) => !(type.partial && a.axis === "tone"))
            .map((a) => (
              <li key={a.axis} className="rounded-2xl bg-cream-2 px-3 py-2 text-[14px] font-bold leading-snug">
                <span className="font-black">
                  {t.type.axes[a.axis]}: {t.type.letters[a.letter]} ({t.type.strength[a.strength]})
                </span>
                <br />
                {a.evidence.length ? a.evidence.join(" · ") : t.type.card.noData}
              </li>
            ))}
        </ul>
      )}
      {type.partial && (
        <p className="mt-2 flex items-center gap-1.5 text-[15px] font-extrabold text-ink-soft">
          <Icon name="lock" className="size-5" /> {t.type.card.locked}
        </p>
      )}
      <p className="mt-1 text-[13px] font-semibold text-ink-soft">{t.type.disclaimer(type.recordings ?? 1)}</p>
    </div>
  );
}

/** Плашка типа в челлендже: кот семейства + имя и код. */
export function TypePlate({ code, caption = "Speaking Type" }: { code: string; caption?: string }) {
  const lang = useLang();
  const fam = familyOf(code);
  return (
    <div className={`flex items-center gap-3 rounded-[22px] border-2 ${fam.border} bg-cream-2 p-2 pr-4`} data-testid="type-plate">
      <FamilyCat code={code} className="size-14 rounded-2xl" />
      <div className="min-w-0 text-left">
        <p className="text-[13px] font-extrabold text-ink-soft">{caption}</p>
        <p className="truncate text-[19px] font-black leading-tight">
          {typeTitle(code, lang)} <span className="text-ink-soft">· {codeLabel(code)}</span>
        </p>
      </div>
    </div>
  );
}
