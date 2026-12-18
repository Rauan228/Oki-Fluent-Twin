"use client";

import { useState } from "react";
import { Icon } from "@/components/ui";
import { track } from "@/lib/client/track";
import { AXES, codeLabel, DISCLAIMER, familyOf, LETTER_LABEL, TYPES, typeTitle } from "@/lib/speakingTypes";
import type { AccentDna, SpeakingType, TypeLetter } from "@/lib/types";

// Карточка Speaking Type (docs/LEARNING-TYPE.md §5.2): плитки букв, кот семейства, «Почему так», тип × акцент.

const STRENGTH = { clear: "явно", lean: "скорее", edge: "на грани" };

export function FamilyCat({ code, className = "" }: { code: string; className?: string }) {
  const fam = familyOf(code);
  return (
    <div className={`${fam.bg} shrink-0 overflow-hidden ${className}`}>
      <img src={fam.img} alt="" className="size-full object-cover object-top" />
    </div>
  );
}

export function TypeTiles({ type }: { type: SpeakingType }) {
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
            <span className="text-center text-[12px] font-extrabold leading-tight text-ink-soft">{hidden ? AXES.tone.title : LETTER_LABEL[a.letter as TypeLetter]}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TypeCard({ type, dna }: { type: SpeakingType; dna?: AccentDna }) {
  const [why, setWhy] = useState(false);
  const fam = familyOf(type.code);
  const info = type.partial ? undefined : TYPES[type.code];
  const title = typeTitle(type.code);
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
          <p><span className="font-black">Сила:</span> {info.strength}</p>
          <p><span className="font-black">Что тренировать:</span> {info.practice}</p>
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
          Тип × акцент: {title} · {region.name} {region.pct}%{dna?.enemy ? ` · главный вызов ${dna.enemy}` : ""}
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
        <span className={`inline-block transition-transform ${why ? "rotate-90" : ""}`}>▸</span> Почему так
      </button>
      {why && (
        <ul className="grid gap-1.5">
          {type.axes
            .filter((a) => !(type.partial && a.axis === "tone"))
            .map((a) => (
              <li key={a.axis} className="rounded-2xl bg-cream-2 px-3 py-2 text-[14px] font-bold leading-snug">
                <span className="font-black">
                  {AXES[a.axis].title}: {LETTER_LABEL[a.letter]} ({STRENGTH[a.strength]})
                </span>
                <br />
                {a.evidence.length ? a.evidence.join(" · ") : "Данных нет — взяли значение по умолчанию"}
              </li>
            ))}
        </ul>
      )}
      {type.partial && (
        <p className="mt-2 flex items-center gap-1.5 text-[15px] font-extrabold text-ink-soft">
          <Icon name="lock" className="size-5" /> 4-ю букву откроет тренировка
        </p>
      )}
      <p className="mt-1 text-[13px] font-semibold text-ink-soft">{DISCLAIMER}</p>
    </div>
  );
}

/** Плашка типа в челлендже: кот семейства + имя и код. */
export function TypePlate({ code, caption = "Speaking Type" }: { code: string; caption?: string }) {
  const fam = familyOf(code);
  return (
    <div className={`flex items-center gap-3 rounded-[22px] border-2 ${fam.border} bg-cream-2 p-2 pr-4`} data-testid="type-plate">
      <FamilyCat code={code} className="size-14 rounded-2xl" />
      <div className="min-w-0 text-left">
        <p className="text-[13px] font-extrabold text-ink-soft">{caption}</p>
        <p className="truncate text-[19px] font-black leading-tight">
          {typeTitle(code)} <span className="text-ink-soft">· {codeLabel(code)}</span>
        </p>
      </div>
    </div>
  );
}
