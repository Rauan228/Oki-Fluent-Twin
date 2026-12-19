"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TypeCard } from "@/components/type/TypeCard";
import { TypeQuiz, useQuizPending } from "@/components/type/TypeQuiz";
import { Btn, Card, Icon, MockBadge, Screen, Spinner, DemoBadge } from "@/components/ui";
import { PlayButton, VideoStage, type VideoStageHandle } from "@/components/VideoStage";
import { rich, useLang } from "@/lib/client/lang";
import { recordChallengeResult } from "@/lib/client/challenges";
import { useFlow } from "@/lib/client/store";
import { hintFor, phonemeLabel, wordTone } from "@/lib/analysis";
import { dict, localizeDna } from "@/lib/i18n";
import type { Finding } from "@/lib/types";

const TONE = {
  good: "bg-good-bg text-good",
  mid: "bg-mid-bg text-mid",
  bad: "bg-bad-bg text-bad",
};

export default function AnalysisPage() {
  const router = useRouter();
  const lang = useLang();
  const tr = dict(lang);
  const mode = useFlow((s) => s.mode);
  const recording = useFlow((s) => s.recording);
  const assess = useFlow((s) => s.assess);
  const findings = useFlow((s) => s.findings);
  const dnaState = useFlow((s) => s.dna);
  const twin = useFlow((s) => s.twin);
  const challenge = useFlow((s) => s.challenge);
  const speakingType = useFlow((s) => s.speakingType);
  const quizPending = useQuizPending();
  const stage = useRef<VideoStageHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [t, setT] = useState(0);

  // Принят вызов: результат уходит автору сразу после разбора (и уточняется, когда откроется тип).
  const typeCode = speakingType?.code;
  useEffect(() => {
    if (challenge && assess.status === "done") void recordChallengeResult();
  }, [challenge, assess.status, typeCode]);

  useEffect(() => {
    if (!recording) router.replace("/");
    else if (assess.status !== "done") router.replace("/processing");
  }, [recording, assess.status, router]);

  if (!recording || !assess.data) return null;
  const dna = { ...dnaState, data: dnaState.data && localizeDna(dnaState.data, lang) };
  const words = assess.data.words;
  const errors = findings.filter((f) => f.soundScore < 60).map((f) => [f.start, f.end] as [number, number]);

  const play = (from?: number) => {
    const v = stage.current?.video;
    if (!v) return;
    if (from !== undefined) v.currentTime = Math.max(0, from);
    if (v.paused || from !== undefined) void v.play().then(() => setPlaying(true));
    else {
      v.pause();
      setPlaying(false);
    }
  };
  const focus = (f: Finding) => {
    setSlow(true);
    play(words[f.wordIndex].start - 0.15);
  };

  return (
    <Screen back="/record" title={tr.analysis.title} badge={mode === "demo" ? <DemoBadge /> : assess.data.mock ? <MockBadge>{tr.analysis.mockAssess}</MockBadge> : undefined}>
      <div className="media-frame">
        <VideoStage
          ref={stage}
          src={recording.url}
          poster={recording.poster}
          frames={recording.frames}
          errors={errors}
          slowOnErrors
          forceSlow={slow}
          mirror={mode !== "demo"}
          className="aspect-[4/3.2]"
          onTime={setT}
          onEnded={() => setPlaying(false)}
        >
          <PlayButton playing={playing} onClick={() => play()} className="absolute bottom-3 left-3 !size-16" />
          <button
            onClick={() => setSlow((v) => !v)}
            className={`absolute bottom-4 right-3 rounded-full px-4 py-2 text-[18px] font-extrabold shadow-[0_4px_0_#dccbb5] ${slow ? "bg-orange text-white" : "bg-cream text-ink"}`}
          >
            0.5×
          </button>
        </VideoStage>
        <p lang="en" className="flex flex-wrap justify-center gap-x-1 gap-y-1.5 px-1 pb-1 pt-3 text-[22px] font-extrabold leading-tight">
          {words.map((w, i) => {
            const active = playing && t >= w.start && t <= w.end;
            return (
              <button
                key={i}
                onClick={() => play(w.start - 0.1)}
                className={`rounded-lg px-1.5 py-0.5 transition-transform ${TONE[wordTone(w.score)]} ${active ? "scale-110 ring-2 ring-orange" : ""}`}
              >
                {w.text}
              </button>
            );
          })}
        </p>
      </div>

      {challenge && (
        <div className="card pop flex items-center gap-3 px-4 py-3" data-testid="challenge-strip">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-black text-ink-soft">⚔️ {tr.challenge.fromFriend(challenge.name)}</p>
            <p className="text-[19px] font-black leading-tight">{tr.challenge.versus(challenge.score, assess.data.overall.pron)}</p>
          </div>
          <button onClick={() => router.push(`/c/${challenge.id}`)} className="btn-primary h-12 shrink-0 rounded-full px-4 text-[16px] font-extrabold">
            {tr.result.compare}
          </button>
        </div>
      )}

      {findings.map((f) => (
        <button key={f.phoneme} onClick={() => focus(f)} className="card pop flex items-center gap-3 px-5 py-4 text-left">
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <span className="shrink-0 whitespace-nowrap rounded-2xl bg-orange px-3 py-1 text-[22px] font-black text-white">{phonemeLabel(f.phoneme)}</span>
              <span className="text-[19px] font-extrabold leading-tight">
                {rich(tr.analysis.soundInWord, { sound: phonemeLabel(f.phoneme), word: <span lang="en">{f.word.replace(/[^A-Za-z']/g, "")}</span> })}
              </span>
            </div>
            <p className="mt-2 text-[16px] font-bold leading-snug text-ink">{hintFor(f.phoneme, f.lipVerdict, f.heard, lang)}</p>
            <p className="mt-1 text-[13px] font-bold text-ink-soft">
              {tr.analysis.soundScore(f.soundScore)}
              {f.lipScore !== undefined ? tr.analysis.lipScore(f.lipScore) : f.phoneme === "θ" || f.phoneme === "ð" ? tr.analysis.tongueHidden : tr.analysis.lipsHidden}
            </p>
          </div>
          <img src="/img/lips.webp" alt="" className="w-[92px] shrink-0" />
        </button>
      ))}

      <div className="card border-2 border-lilac px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-lilac px-4 py-1 text-[19px] font-extrabold">Accent DNA</span>
          {dna.data?.mock && <MockBadge>{tr.analysis.mockDna}</MockBadge>}
        </div>
        {dna.data ? (
          <div className="mt-2 text-[19px] font-extrabold leading-snug">
            <p>{dna.data.regions.map((r) => `${r.name} ${r.pct}%`).join(" · ")}</p>
            <p>{tr.analysis.enemy(dna.data.enemy)}</p>
            <p>{dna.data.joke}</p>
          </div>
        ) : dna.status === "error" ? (
          <p className="mt-2 text-[16px] font-bold">{tr.analysis.dnaFailed}</p>
        ) : (
          <p className="mt-2 flex items-center gap-2 text-[16px] font-bold text-ink-soft">
            <Spinner /> {tr.analysis.dnaLoading}
          </p>
        )}
        <p className="mt-1 text-[13px] font-semibold text-ink-soft">{tr.common.forFun}</p>
      </div>

      {/* Speaking Type: опрос занимает паузу, пока готовится голос двойника, потом — карточка типа. */}
      {quizPending ? <TypeQuiz where="analysis" /> : speakingType && <TypeCard type={speakingType} dna={dna.data} />}

      <div className="mt-2 flex flex-col gap-3">
        {twin.status === "done" ? (
          <Btn onClick={() => router.push("/twin")} icon={<Icon name="mic" className="size-7" />}>
            {tr.analysis.hearTwin}
          </Btn>
        ) : twin.status === "error" ? (
          <>
            <Card className="bg-butter px-5 py-3 text-[15px] font-bold">{tr.analysis.twinFailed}</Card>
            <Btn onClick={() => router.push("/coach")}>{tr.analysis.practice}</Btn>
          </>
        ) : (
          <Btn disabled icon={<Spinner className="size-7" />}>
            {tr.analysis.twinPending}
          </Btn>
        )}
      </div>
    </Screen>
  );
}
