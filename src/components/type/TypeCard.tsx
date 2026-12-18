"use client";

import { useState } from "react";
import { Icon } from "@/components/ui";
import { useLang, useT } from "@/lib/client/lang";
import { shareType } from "@/lib/client/shareType";
import { track } from "@/lib/client/track";
import { AXES, AXIS_ORDER, codeLabel, familyOf, MYSTERY_ART, pairLine, partners, typeArt, typeInfo, typeTitle } from "@/lib/speakingTypes";
import type { AccentDna, AxisResult, SpeakingType } from "@/lib/types";

// Карточка Speaking Type: большой кот-персонаж, имя и одна строка — понятно за 3 секунды; шкалы с точкой «ты здесь»
// раскрывают цифры по тапу; четвёртая буква — секрет до тренировки. Анимации выключаются при prefers-reduced-motion.

/** Иллюстрация типа (полный код) или семейства (неполный). Грузится лениво — на странице только нужные картинки. */
export function TypeArt({ code, className = "", imgClassName = "" }: { code: string; className?: string; imgClassName?: string }) {
  const fam = familyOf(code);
  return (
    <div className={`${fam.bg} shrink-0 overflow-hidden ${className}`}>
      <img key={code} src={typeArt(code)} alt="" loading="lazy" decoding="async" className={`size-full object-cover object-top ${imgClassName}`} />
    </div>
  );
}

/** Прежнее имя для коуча и сравнения в челлендже. */
export const FamilyCat = TypeArt;

const REACTIONS = ["tc-hop", "tc-wiggle", "tc-spin"];

function AxisRow({ a, code, hidden, open, onToggle }: { a: AxisResult; code: string; hidden: boolean; open: boolean; onToggle: () => void }) {
  const t = useT();
  const fam = familyOf(code);
  const [p1, p2] = AXES[a.axis].poles;
  // value: 1 — первый полюс (слева), 0 — второй (справа).
  const pos = Math.min(94, Math.max(6, (1 - a.value) * 100));
  const id = `axis-${a.axis}`;
  return (
    <li className={`rounded-[22px] transition-colors ${open ? "bg-cream-2" : ""}`}>
      <button onClick={onToggle} aria-expanded={open} aria-controls={id} className="w-full px-3 pb-2.5 pt-2 text-left" data-testid={`axis-${a.axis}`}>
        <span className="flex items-center justify-between gap-2 text-[13px] font-extrabold leading-tight">
          <span className={!hidden && a.letter === p1 ? "text-ink" : "text-ink-soft/70"}>
            <b className="font-black">{p1}</b> {t.type.letters[p1]}
          </span>
          <span className="text-[12px] font-black uppercase tracking-wide text-ink-soft">{t.type.axes[a.axis]}</span>
          <span className={`text-right ${!hidden && a.letter === p2 ? "text-ink" : "text-ink-soft/70"}`}>
            {t.type.letters[p2]} <b className="font-black">{p2}</b>
          </span>
        </span>
        <span className="relative mt-2 block h-3 rounded-full bg-gradient-to-r from-line via-cream-2 to-line">
          {hidden ? (
            <span className="tc-secret absolute inset-0 flex items-center justify-center gap-1.5 rounded-full text-[11px] font-black uppercase tracking-wider text-lilac-ink">
              <img src={MYSTERY_ART} alt="" loading="lazy" className="-my-3 size-8 object-contain" /> {t.type.card.secret}
            </span>
          ) : (
            <span className="tc-dot absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pos}%` }}>
              <span className={`block size-6 rounded-full border-[3px] border-white shadow-[0_2px_6px_rgb(0_0_0/0.25)] ${fam.dot}`} />
              <span className="sr-only">{t.type.card.youHere}</span>
            </span>
          )}
        </span>
      </button>
      {open && (
        <div id={id} className="pop px-3 pb-3 text-[14px] font-bold leading-snug">
          {hidden ? (
            <p className="flex items-center gap-1.5 text-ink-soft">
              <Icon name="lock" className="size-5" /> {t.type.card.locked}
            </p>
          ) : (
            <>
              <p className="mb-1.5">
                <span className={`mr-1.5 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-black ${fam.tile}`}>
                  {a.letter} · {t.type.strength[a.strength]}
                </span>
                {t.type.letters[a.letter]}
              </p>
              <ul className="grid gap-1">
                {(a.evidence.length ? a.evidence : [t.type.card.noData]).map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-orange" />
                    <span>{e}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function TypeCard({ type, dna, share = true }: { type: SpeakingType; dna?: AccentDna; share?: boolean }) {
  const lang = useLang();
  const t = useT();
  const c = t.type.card;
  const fam = familyOf(type.code, lang);
  const info = type.partial ? undefined : typeInfo(type.code, lang);
  const title = typeTitle(type.code, lang);
  const gap = type.axes.find((a) => a.gap && !(type.partial && a.axis === "tone"))?.gap;
  const region = dna?.regions[0];
  const [open, setOpen] = useState<string | null>(null);
  const [pet, setPet] = useState(0);
  const mates = partners(type.code);
  const [mate, setMate] = useState(0);
  // Четвёртая буква открылась на глазах (после коуча): переворот плитки, блик и смена кота.
  const [seenPartial, setSeenPartial] = useState(type.partial);
  const [revealed, setRevealed] = useState(false);
  if (seenPartial !== type.partial) {
    setSeenPartial(type.partial);
    if (!type.partial) setRevealed(true);
  }

  const toggle = (axis: string) => {
    if (open !== axis) track("type_axis_opened", { code: type.code, axis });
    setOpen(open === axis ? null : axis);
  };

  return (
    <section className="tc-card-in card overflow-hidden !p-0" data-testid="type-card" data-revealed={revealed || undefined}>
      <div className={`relative bg-gradient-to-b ${fam.hero} px-5 pb-6 pt-4`}>
        <span key={revealed ? "shine-2" : "shine-1"} aria-hidden className="tc-shine pointer-events-none absolute inset-0" />
        <div className="relative flex items-center justify-between gap-2">
          <span className="rounded-full bg-white/75 px-3.5 py-1 text-[15px] font-black tracking-wide">Speaking Type</span>
          {revealed && <span className="tc-pop-in rounded-full bg-ink px-3 py-1 text-[13px] font-black text-white">✨ {c.revealed}</span>}
        </div>

        <button
          onClick={() => {
            setPet((n) => n + 1);
            track("type_cat_petted", { code: type.code });
          }}
          aria-label={c.tapCat}
          className="relative mx-auto -mt-1 block size-[236px] rounded-full focus-visible:outline-4 focus-visible:outline-orange"
        >
          <span aria-hidden className="absolute inset-[14%] rounded-full bg-white/45 blur-xl" />
          <span key={pet} className={`relative block size-full ${pet ? REACTIONS[pet % REACTIONS.length] : ""}`}>
            <img
              key={type.code}
              src={typeArt(type.code)}
              alt=""
              loading="lazy"
              decoding="async"
              className={`size-full object-contain drop-shadow-[0_10px_14px_rgb(120_60_0/0.25)] ${revealed ? "tc-art-reveal" : ""}`}
            />
          </span>
          {pet > 0 && (
            <span key={`s${pet}`} aria-hidden className="pointer-events-none absolute inset-0">
              <span className="tc-sparkle absolute left-[8%] top-[18%] text-[22px]">✨</span>
              <span className="tc-sparkle absolute right-[6%] top-[8%] text-[18px] [animation-delay:80ms]">💛</span>
              <span className="tc-sparkle absolute bottom-[14%] right-[12%] text-[20px] [animation-delay:160ms]">✨</span>
            </span>
          )}
        </button>

        <h3 className="relative text-center text-[32px] font-black leading-[1.05]">{title}</h3>
        <div className="relative mt-2 flex justify-center gap-1.5" aria-label={codeLabel(type.code)}>
          {type.axes.map((a, i) => {
            const hidden = type.partial && a.axis === "tone";
            return hidden ? (
              <span key={a.axis} title={c.locked} className="tc-secret grid size-11 place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-white/80 bg-ink/80">
                <img src={MYSTERY_ART} alt="" loading="lazy" className="size-10 object-contain" />
              </span>
            ) : (
              <span
                key={revealed && a.axis === "tone" ? "tone-new" : a.axis}
                className={`grid size-11 place-items-center rounded-2xl text-[24px] font-black shadow-[0_3px_0_rgb(0_0_0/0.15)] ${fam.tile} ${revealed && a.axis === "tone" ? "tc-letter-reveal" : "tc-letter-in"}`}
                style={{ animationDelay: revealed ? undefined : `${200 + i * 110}ms` }}
              >
                {a.letter}
              </span>
            );
          })}
        </div>
        <p className="relative mx-auto mt-3 max-w-[320px] text-center text-[17px] font-extrabold leading-snug">{info?.about ?? fam.about}</p>
      </div>

      {gap && (
        <div className="relative mx-4 -mt-3 rounded-[20px] bg-butter px-4 py-2.5 shadow-[0_4px_0_#e9c95d]">
          <p className="text-[12px] font-black uppercase tracking-wide text-orange-deep">💡 {c.gapTitle}</p>
          <p className="text-[15px] font-extrabold leading-snug">{gap}</p>
        </div>
      )}

      <div className="px-3 pb-4 pt-3">
        <div className="px-2">
          <p className="text-[18px] font-black">{c.axesTitle}</p>
          <p className="text-[13px] font-bold text-ink-soft">{c.axesHint}</p>
        </div>
        <ul className="mt-1.5 grid gap-0.5">
          {AXIS_ORDER.map((axis) => {
            const a = type.axes.find((x) => x.axis === axis)!;
            return <AxisRow key={axis} a={a} code={type.code} hidden={type.partial && axis === "tone"} open={open === axis} onToggle={() => toggle(axis)} />;
          })}
        </ul>

        {info && (
          <div className="mt-3 grid grid-cols-2 gap-2 px-1">
            <div className="rounded-[20px] bg-good-bg px-3 py-2.5">
              <p className="text-[12px] font-black uppercase tracking-wide text-good">⚡ {c.strengthLabel.replace(/:$/, "")}</p>
              <p className="mt-0.5 text-[14px] font-bold leading-snug">{info.strength}</p>
            </div>
            <div className="rounded-[20px] bg-mid-bg px-3 py-2.5">
              <p className="text-[12px] font-black uppercase tracking-wide text-mid">🎯 {c.practiceLabel.replace(/:$/, "")}</p>
              <p className="mt-0.5 text-[14px] font-bold leading-snug">{info.practice}</p>
            </div>
          </div>
        )}

        {type.badges.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 px-1">
            {type.badges.map((b) => (
              <span key={b.id} className="rounded-full bg-cream-2 px-3 py-1 text-[13px] font-extrabold">
                🏅 {b.text}
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 rounded-[22px] bg-cream-2 px-3 py-3">
          <p className="px-1 text-[15px] font-black">{c.compatible}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {mates.map((m, i) => (
              <button
                key={m}
                onClick={() => setMate(i)}
                aria-pressed={mate === i}
                className={`flex items-center gap-2 rounded-[18px] p-1.5 pr-2 text-left transition-colors ${mate === i ? "bg-white shadow-[0_3px_0_#e3d3bd]" : ""}`}
              >
                <TypeArt code={m} className="size-12 rounded-2xl" />
                <span className="min-w-0 text-[13px] font-black leading-tight">
                  {typeTitle(m, lang)}
                  <span className="block text-[12px] text-ink-soft">{codeLabel(m)}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 px-1 text-[14px] font-bold leading-snug">{pairLine(type.code, mates[mate], lang).line}</p>
        </div>

        {region && (
          <p className="mt-3 px-2 text-[14px] font-extrabold leading-snug text-ink-soft">
            🧬 {c.typeAccent(title, region.name, region.pct)}
            {dna?.enemy ? c.typeAccentEnemy(dna.enemy) : ""}
          </p>
        )}

        {share && (
          <button
            onClick={() => void shareType(type.code, lang)}
            className="btn-primary mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-full text-[18px] font-extrabold"
          >
            <Icon name="share" className="size-6" /> {t.share.shareType}
          </button>
        )}
        <p className="mt-2 px-2 text-center text-[12px] font-semibold text-ink-soft">{t.type.disclaimer(type.recordings ?? 1)}</p>
      </div>
    </section>
  );
}

/** Плашка типа в челлендже: кот-персонаж на фоне семейства, имя и код. */
export function TypePlate({ code, caption = "Speaking Type" }: { code: string; caption?: string }) {
  const lang = useLang();
  const fam = familyOf(code, lang);
  const info = code.length === 4 ? typeInfo(code, lang) : undefined;
  return (
    <div className={`flex items-center gap-3 rounded-[22px] bg-gradient-to-br ${fam.hero} p-2 pr-4`} data-testid="type-plate">
      <img src={typeArt(code)} alt="" loading="lazy" decoding="async" className="size-[84px] shrink-0 object-contain drop-shadow-[0_6px_8px_rgb(120_60_0/0.2)]" />
      <div className="min-w-0 text-left">
        <p className="text-[13px] font-extrabold text-ink-soft">{caption}</p>
        <p className="text-[21px] font-black leading-tight">
          {typeTitle(code, lang)} <span className="text-[16px] text-ink-soft">· {codeLabel(code)}</span>
        </p>
        <p className="mt-0.5 line-clamp-2 text-[13px] font-bold leading-snug">{info?.about ?? fam.about}</p>
      </div>
    </div>
  );
}
