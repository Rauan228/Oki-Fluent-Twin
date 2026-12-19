"use client";

import { Spinner } from "@/components/ui";
import { useOwnerFeed } from "@/lib/client/challenges";
import { useLang, useT } from "@/lib/client/lang";
import type { Lang } from "@/lib/i18n";
import { isTypeCode, MYSTERY_ART, SPEAKING_TYPE_ON, typeArt, typeTitle } from "@/lib/speakingTypes";
import type { ChallengeResult } from "@/lib/types";

const LOCALE: Record<Lang, string> = { ru: "ru-RU", en: "en-GB", kk: "kk-KZ" };

/** «19.12, 09:56»: числами — у kk-KZ в браузерах нет коротких названий месяцев («М12»). */
function when(at: number, lang: Lang) {
  return new Intl.DateTimeFormat(LOCALE[lang], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
}

/** «Кто принял вызов»: имя, тип с котом, балл, дата и кто впереди. Видна только автору (по его ключу). */
export function ResultsFeed({ id, token, authorScore }: { id: string; token?: string; authorScore: number }) {
  const t = useT();
  const lang = useLang();
  const feed = useOwnerFeed(id, token);

  return (
    <div data-testid="results-feed">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <p className="text-[19px] font-black">{t.challenge.feedTitle}</p>
        {token && feed.status === "ok" && feed.results.length > 0 && <span className="text-[13px] font-black text-ink-soft">{feed.results.length}</span>}
      </div>
      {!token ? (
        <p className="mt-1 px-1 text-[14px] font-bold text-ink-soft">{t.challenge.noFeed}</p>
      ) : feed.status === "loading" ? (
        <div className="grid place-items-center py-4 text-orange">
          <Spinner className="size-7" />
        </div>
      ) : feed.status === "forbidden" ? (
        <p className="mt-1 px-1 text-[14px] font-bold text-ink-soft">{t.challenge.noFeed}</p>
      ) : feed.results.length === 0 ? (
        <p className="mt-2 rounded-[20px] bg-cream-2 px-4 py-3 text-[15px] font-bold leading-snug" data-testid="feed-empty">
          {t.challenge.feedEmpty}
        </p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {feed.results.map((r) => (
            <FeedRow key={r.id} r={r} authorScore={authorScore} lang={lang} />
          ))}
        </ul>
      )}
      {token && feed.status !== "forbidden" && (
        <p className="mt-2 flex items-center gap-1.5 px-1 text-[12px] font-bold text-ink-soft">
          <span className={`size-2 rounded-full ${feed.status === "error" ? "bg-bad" : "animate-pulse bg-good"}`} />
          {feed.status === "error" ? t.challenge.feedError : t.challenge.feedLive}
        </p>
      )}
    </div>
  );
}

function FeedRow({ r, authorScore, lang }: { r: ChallengeResult; authorScore: number; lang: Lang }) {
  const t = useT();
  const type = SPEAKING_TYPE_ON && isTypeCode(r.speakingType) ? r.speakingType : undefined;
  const mark =
    r.score > authorScore
      ? { text: t.challenge.beatYou, cls: "bg-orange text-white" }
      : r.score < authorScore
        ? { text: t.challenge.youLead, cls: "bg-good-bg text-good" }
        : { text: t.challenge.tie, cls: "bg-butter text-ink" };
  return (
    <li className="pop flex items-center gap-3 rounded-[20px] bg-cream-2 p-2 pr-3" data-testid="feed-row">
      <img src={type ? typeArt(type) : MYSTERY_ART} alt="" loading="lazy" className="size-14 shrink-0 rounded-2xl bg-white/70 object-contain" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] font-black leading-tight">
          {r.name || t.challenge.friend}
          {r.demo && <span className="ml-1.5 rounded-full bg-butter px-2 py-0.5 align-middle text-[11px] font-bold text-orange-deep">{t.challenge.demoTag}</span>}
        </p>
        <p className="truncate text-[13px] font-bold text-ink-soft">
          {type ? `${typeTitle(type, lang)} · ` : ""}
          {when(r.createdAt, lang)}
        </p>
        <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-black ${mark.cls}`}>{mark.text}</span>
      </div>
      <p className="shrink-0 text-[26px] font-black leading-none">
        {r.score}
        <span className="text-[14px] text-ink-soft">/100</span>
      </p>
    </li>
  );
}
