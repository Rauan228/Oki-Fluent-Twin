"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChallengeCreator, MyChallenge } from "@/components/challenge/ChallengeCreator";
import { ChallengeHero, challengeType } from "@/components/challenge/ChallengeHero";
import { Comparison, outcome, type Side } from "@/components/challenge/Comparison";
import { Btn, Card, Icon, LinkBtn, Pill, Screen } from "@/components/ui";
import {
  challengeLink,
  isDemoOnLive,
  recordChallengeResult,
  rememberName,
  useLocalChallenges,
  type ChallengeCardInput,
} from "@/lib/client/challenges";
import { useT } from "@/lib/client/lang";
import { flow, useFlow } from "@/lib/client/store";
import { track } from "@/lib/client/track";
import { highlightWord, PHRASES } from "@/lib/phrases";
import { SPEAKING_TYPE_ON } from "@/lib/speakingTypes";
import type { Challenge, PhraseId } from "@/lib/types";

/**
 * /c/[id] — один адрес для всех ролей:
 *   автор (ключ в localStorage)       → «Твой вызов»: ссылка и кто принял;
 *   друг после прохождения            → сравнение «ты — автор» и «Бросить свой вызов»;
 *   друг впервые                      → кто зовёт, балл, тип, что делать и сколько это займёт → «Принять вызов».
 */
export function ChallengeView({ challenge }: { challenge: Challenge }) {
  const local = useLocalChallenges();
  const inSession = useFlow((s) => s.challenge?.id === challenge.id && s.assess.status === "done");
  if (local.own[challenge.id]) return <OwnerView challenge={challenge} />;
  if (inSession || local.played[challenge.id]) return <ResultView challenge={challenge} />;
  return <AcceptView challenge={challenge} />;
}

function AcceptView({ challenge }: { challenge: Challenge }) {
  const router = useRouter();
  const t = useT();
  const local = useLocalChallenges();
  const [name, setName] = useState<string | null>(null);
  const value = name ?? local.name ?? "";
  const type = challengeType(challenge);

  useEffect(() => {
    track("challenge_opened", { inviterCode: type });
  }, [type]);

  const go = (to: "/start" | "/demo") => {
    rememberName(value);
    track(to === "/start" ? "challenge_accepted" : "challenge_example", { inviterCode: type });
    flow.resetResults({ mode: "live", challenge, phraseId: challenge.phraseId });
    router.push(to);
  };

  return (
    <Screen back="/">
      <div data-ch-accept className="flex flex-col gap-4">
        <ChallengeHero challenge={challenge} heading={t.challenge.title(challenge.name)}>
          <p className="text-center text-[20px] font-black text-orange">{t.challenge.ask}</p>
        </ChallengeHero>

        <Card className="px-4 py-4">
          <p className="px-1 text-[19px] font-black">{t.challenge.stepsTitle}</p>
          <ol className="mt-2 grid gap-2">
            {t.challenge.steps(challenge.name).map((s, i) => (
              <li key={i} className="flex items-start gap-3 text-[16px] font-bold leading-snug">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-orange text-[15px] font-black text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 rounded-[20px] bg-cream-2 px-4 py-3">
            <p className="text-[12px] font-black uppercase tracking-wide text-ink-soft">{t.challenge.phraseLabel}</p>
            <Phrase phraseId={challenge.phraseId} />
          </div>
        </Card>

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            go("/start");
          }}
        >
          <label className="title-shadow px-2 text-[17px] font-extrabold text-white" htmlFor="friend-name">
            {t.challenge.nameLabel(challenge.name)}
          </label>
          <input
            id="friend-name"
            value={value}
            maxLength={24}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
            placeholder={t.challenge.namePlaceholder}
            className="h-14 rounded-full border-2 border-line bg-white px-5 text-[18px] font-bold outline-none focus:border-orange"
          />
          <Btn type="submit" icon={<Icon name="mic" className="size-7" />}>
            {t.challenge.accept}
          </Btn>
          <p className="title-shadow text-center text-[15px] font-extrabold text-white">{t.challenge.duration}</p>
        </form>

        <button type="button" onClick={() => go("/demo")} className="btn-soft mx-auto flex h-[52px] w-[86%] items-center justify-center gap-3 rounded-full text-[18px] font-extrabold">
          <Icon name="play" className="size-6 text-orange" />
          {t.challenge.example}
        </button>
        {!challenge.demo && <p className="title-shadow -mt-2 px-4 text-center text-[13px] font-bold text-white/95">{t.challenge.exampleNote(challenge.name)}</p>}
        <p className="text-center text-[13px] font-semibold text-white/90">{t.common.forFun}</p>
      </div>
    </Screen>
  );
}

function OwnerView({ challenge }: { challenge: Challenge }) {
  const t = useT();
  return (
    <Screen back="/">
      <ChallengeHero challenge={challenge} heading={challenge.name} pill={<Pill className="!py-1 !text-[14px]">{t.challenge.ownerTitle}</Pill>} />
      <MyChallenge id={challenge.id} />
      <LinkBtn href="/" className="mx-auto !w-[86%]">
        {t.challenge.home}
      </LinkBtn>
    </Screen>
  );
}

function ResultView({ challenge }: { challenge: Challenge }) {
  const router = useRouter();
  const t = useT();
  const local = useLocalChallenges();
  const played = local.played[challenge.id];
  const inSession = useFlow((s) => s.challenge?.id === challenge.id && s.assess.status === "done");
  const mode = useFlow((s) => s.mode);
  const flowScore = useFlow((s) => s.assess.data?.overall.pron);
  const flowHard = useFlow((s) => s.findings[0]?.phoneme);
  const flowType = useFlow((s) => (SPEAKING_TYPE_ON ? s.speakingType?.code : undefined));
  const twinDone = useFlow((s) => s.twin.status === "done");
  const demoOnLive = inSession && isDemoOnLive(challenge, mode);

  // Результат этой сессии отправляем автору (и уточняем, если тип открылся позже). Пример на живом вызове — нет.
  useEffect(() => {
    if (inSession) void recordChallengeResult();
  }, [inSession, flowScore, flowType]);

  const me: Side | null =
    inSession && flowScore !== undefined
      ? { name: t.common.you, score: flowScore, hard: flowHard, type: flowType }
      : played
        ? { name: t.common.you, score: played.score, hard: played.hardPhoneme, type: SPEAKING_TYPE_ON ? played.speakingType : undefined }
        : null;
  if (!me) return null;
  const them: Side = { name: challenge.name, score: challenge.score, hard: challenge.hardPhoneme, type: challengeType(challenge) };
  const result = outcome(me.score, them.score);

  const card = (): ChallengeCardInput => {
    const s = flow.get();
    return inSession
      ? { score: me.score, phraseId: challenge.phraseId, hardPhoneme: me.hard ?? "", accentDna: s.dna.data, speakingType: me.type, demo: s.mode === "demo" }
      : { score: me.score, phraseId: challenge.phraseId, hardPhoneme: me.hard ?? "", speakingType: me.type, demo: played?.demo };
  };
  const share = async () => {
    const text =
      result === "win"
        ? t.result.winText(challenge.name, me.score, them.score)
        : result === "lose"
          ? t.result.loseText(challenge.name, me.score, them.score)
          : t.result.tieText(challenge.name, me.score);
    const url = challengeLink(challenge.id);
    try {
      if (navigator.share) await navigator.share({ title: "Oki Fluent Twin", text, url });
      else await navigator.clipboard.writeText(`${text} ${url}`);
    } catch {
      /* закрыли меню */
    }
  };

  return (
    <Screen back={inSession ? "/analysis" : "/"} title={t.result.title}>
      {demoOnLive && <Card className="bg-butter px-5 py-3 text-[15px] font-bold leading-snug">{t.result.demoNote(challenge.name)}</Card>}
      <Comparison them={them} me={me} phraseId={challenge.phraseId} />
      <p className="title-shadow text-center text-[21px] font-extrabold leading-snug text-white" data-testid="verdict">
        {result === "win" ? t.result.win : result === "lose" ? t.result.lose : t.result.tie}
      </p>
      {!demoOnLive && played?.sent && <p className="-mt-2 text-center text-[14px] font-bold text-white/95">✓ {t.result.sent(challenge.name)}</p>}

      {demoOnLive ? (
        <Btn
          onClick={() => {
            flow.resetResults({ mode: "live", challenge, phraseId: challenge.phraseId });
            router.push("/start");
          }}
          icon={<Icon name="mic" className="size-7" />}
        >
          {t.common.recordMe}
        </Btn>
      ) : (
        <ChallengeCreator card={card} from={challenge.id} label={t.result.chain} primary />
      )}
      <Btn variant="soft" size="md" onClick={share} icon={<Icon name="share" className="size-6" />}>
        {t.result.share}
      </Btn>
      {inSession && (
        <Btn variant="soft" size="md" onClick={() => router.push(twinDone ? "/twin" : "/analysis")}>
          {twinDone ? t.result.myTwin : t.result.myAnalysis}
        </Btn>
      )}
      <LinkBtn href="/" className="mx-auto !w-[86%]">
        {t.result.home}
      </LinkBtn>
    </Screen>
  );
}

/** Фраза вызова с выделенным словом-ловушкой. */
function Phrase({ phraseId }: { phraseId: PhraseId }) {
  const text = PHRASES[phraseId].text;
  const hl = highlightWord(phraseId);
  const i = text.indexOf(hl);
  return (
    <p lang="en" className="mt-1 text-[19px] font-extrabold leading-snug">
      {text.slice(0, i)}
      <span className="text-orange">{hl}</span>
      {text.slice(i + hl.length)}
    </p>
  );
}
