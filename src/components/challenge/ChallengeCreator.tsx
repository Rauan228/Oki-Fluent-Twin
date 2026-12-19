"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, Icon, Spinner } from "@/components/ui";
import { challengeLink, createChallenge, ownChallengeOfSession, rememberName, useLocalChallenges, type ChallengeCardInput } from "@/lib/client/challenges";
import { useT } from "@/lib/client/lang";
import { useFlow } from "@/lib/client/store";
import { ResultsFeed } from "./ResultsFeed";
import { ShareLink } from "./ShareLink";

/** «Мой вызов»: ссылка, кнопки отправки и лента друзей. */
export function MyChallenge({ id, compact = false }: { id: string; compact?: boolean }) {
  const t = useT();
  const own = useLocalChallenges().own[id];
  if (!own) return null;
  return (
    <Card className="flex flex-col gap-3 px-4 py-4" data-testid="my-challenge">
      <div className="px-1">
        <p className="text-[21px] font-black">{t.challenge.mine}</p>
        <p className="text-[14px] font-bold leading-snug text-ink-soft">{t.challenge.mineHint}</p>
      </div>
      <ShareLink url={challengeLink(id)} text={t.challenge.shareText(own.name)} />
      <ResultsFeed id={id} token={own.token} authorScore={own.score} />
      {compact && (
        <Link href={`/c/${id}`} className="px-1 text-[15px] font-black text-orange">
          {t.challenge.openPage} →
        </Link>
      )}
    </Card>
  );
}

/**
 * Создание вызова: кнопка → имя → ссылка и лента. Вызов этой сессии уже есть — сразу показываем его,
 * чтобы «назад/вперёд» не плодили новые ссылки.
 */
export function ChallengeCreator({
  card,
  from,
  label,
  primary = false,
}: {
  card: () => ChallengeCardInput;
  /** id вызова, на который отвечаем своим. */
  from?: string;
  label?: string;
  primary?: boolean;
}) {
  const t = useT();
  const local = useLocalChallenges();
  const session = useFlow((s) => s.sessionId);
  const existing = ownChallengeOfSession(local, session, from);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"failed" | "limited" | null>(null);
  const value = name ?? local.name ?? "";

  if (existing) return <MyChallenge id={existing} compact />;

  const create = async () => {
    const n = value.trim();
    if (!n || busy) return;
    setBusy(true);
    setError(null);
    try {
      rememberName(n);
      await createChallenge(n, card(), from);
    } catch (e) {
      setError((e as { status?: number }).status === 429 ? "limited" : "failed");
    }
    setBusy(false);
  };

  if (!open)
    return (
      <Btn variant={primary ? "primary" : "soft"} size={primary ? "lg" : "md"} onClick={() => setOpen(true)} icon={<Icon name="link" className={primary ? "size-7" : "size-6"} />}>
        {label ?? t.challenge.open}
      </Btn>
    );
  return (
    <Card className="px-5 py-4" data-testid="challenge-creator">
      <label className="text-[17px] font-extrabold" htmlFor="ch-name">
        {t.challenge.creatorLabel}
      </label>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input
          id="ch-name"
          value={value}
          maxLength={24}
          autoComplete="given-name"
          autoFocus
          onChange={(e) => setName(e.target.value)}
          placeholder={t.challenge.namePlaceholder}
          className="h-12 min-w-0 flex-1 rounded-full border-2 border-line bg-white px-4 text-[17px] font-bold outline-none focus:border-orange"
        />
        <button type="submit" disabled={!value.trim() || busy} className="btn-primary h-12 shrink-0 rounded-full px-5 text-[16px] font-extrabold disabled:opacity-60">
          {busy ? <Spinner /> : t.challenge.create}
        </button>
      </form>
      {error && <p className="mt-2 text-[14px] font-bold text-bad">{error === "limited" ? t.challenge.limited : t.challenge.createFailed}</p>}
    </Card>
  );
}
