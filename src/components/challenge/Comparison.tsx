"use client";

import { phonemeLabel } from "@/lib/analysis";
import { useLang, useT } from "@/lib/client/lang";
import { PHRASES } from "@/lib/phrases";
import { codeLabel, familyOf, pairLine, typeArt, typeTitle } from "@/lib/speakingTypes";
import type { PhraseId } from "@/lib/types";

export interface Side {
  name: string;
  score: number;
  hard?: string;
  type?: string;
}

export type Outcome = "win" | "lose" | "tie";

/** Исход для того, кто принял вызов. */
export function outcome(me: number, them: number): Outcome {
  return me > them ? "win" : me < them ? "lose" : "tie";
}

function Player({ p, fallbackImg, winner }: { p: Side; fallbackImg: string; winner: boolean }) {
  const t = useT();
  const lang = useLang();
  const fam = p.type ? familyOf(p.type, lang) : undefined;
  return (
    <div className={`relative rounded-[22px] bg-cream-2 pb-3 text-center ${winner ? "ring-4 ring-orange" : ""}`} data-testid="cmp-player">
      {winner && (
        <span className="absolute left-1/2 top-2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-orange px-3 py-0.5 text-[13px] font-black text-white shadow-[0_3px_0_var(--color-orange-deep)]">
          👑 {t.result.winner}
        </span>
      )}
      <div className={`overflow-hidden rounded-[22px] ${fam ? `bg-gradient-to-b ${fam.hero}` : "bg-teal"}`}>
        <img src={p.type ? typeArt(p.type) : fallbackImg} alt="" className={`aspect-square w-full ${p.type ? "object-contain p-2 pt-7" : "object-cover"}`} />
      </div>
      <p className="mt-2 truncate px-2 text-[20px] font-black">{p.name}</p>
      <p className="mx-2 mt-1 rounded-full bg-[#f1e0c8] py-1.5 text-[22px] font-black">{t.common.outOf100(p.score)}</p>
      {p.hard && <p className="mt-2 px-1 text-[14px] font-bold">{t.result.hardSound(phonemeLabel(p.hard))}</p>}
      {p.type && (
        <p className="mt-1 px-1 text-[13px] font-black leading-tight">
          {typeTitle(p.type, lang)} <span className="text-ink-soft">· {codeLabel(p.type)}</span>
        </p>
      )}
    </div>
  );
}

/** Две карточки «автор — ты», победитель, фраза и совместимость типов (ТЗ §5.7 S-4). */
export function Comparison({ them, me, phraseId }: { them: Side; me: Side; phraseId: PhraseId }) {
  const t = useT();
  const lang = useLang();
  const result = outcome(me.score, them.score);
  const phrase = PHRASES[phraseId].text.split(/(?<=[.!?])\s/)[0];
  const pair = them.type && me.type ? pairLine(them.type, me.type, lang) : null;
  return (
    <div className="card p-3" data-testid="comparison" data-outcome={result}>
      <p className="py-1 text-center text-[24px] font-black">{t.common.pronunciation}</p>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <Player p={them} fallbackImg="/img/tile-friend.webp" winner={result === "lose"} />
        <Player p={me} fallbackImg="/img/tile-me.webp" winner={result === "win"} />
      </div>
      <div className="mt-2 flex items-center gap-3 rounded-[22px] bg-cream-2 px-4 py-3">
        <img src="/img/lips.webp" alt="" className="w-12 shrink-0" />
        <span className="h-8 w-[2px] shrink-0 bg-line" />
        <span lang="en" className="text-[16px] font-extrabold leading-snug">
          {phrase}
        </span>
      </div>
      {pair && (
        <div className="mt-2 rounded-[22px] bg-lilac px-4 py-3 text-center" data-testid="type-pair">
          <p className="text-[19px] font-black">{t.result.match(pair.same, pair.total)}</p>
          <p className="mt-1 text-[15px] font-bold leading-snug">{pair.line}</p>
        </div>
      )}
    </div>
  );
}
