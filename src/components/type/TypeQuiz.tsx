"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon, Spinner } from "@/components/ui";
import { answerQuiz, skipQuiz } from "@/lib/client/speakingType";
import { useLang, useT } from "@/lib/client/lang";
import { useFlow } from "@/lib/client/store";
import { track } from "@/lib/client/track";
import {
  cancelVoiceAnswer,
  onLevels,
  setQuizMode,
  showTap,
  startVoiceAnswer,
  stopVoiceAnswer,
  useQuizMode,
  voiceAvailable,
} from "@/lib/client/voiceAnswer";
import { QUESTIONS, SPEAKING_TYPE_ON } from "@/lib/speakingTypes";
import { VOICE_OPTIONS } from "@/lib/voiceAnswer";

// Опрос Speaking Type: 4 вопроса, пока готовится двойник. В живом режиме — голосом (вариант говорят по-английски),
// тап всегда рядом; в демо — только тап. Всегда можно пропустить.

export function useQuizPending(): boolean {
  const quiz = useFlow((s) => s.quiz);
  const skipped = useFlow((s) => s.quizSkipped);
  return SPEAKING_TYPE_ON && !skipped && QUESTIONS.some((q) => quiz[q.axis] === undefined);
}

const noop = () => () => undefined;

/** Живая волна микрофона: столбики по уровням VAD. */
function Wave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      onLevels((levels) => {
        const c = ref.current;
        const g = c?.getContext("2d");
        if (!c || !g) return;
        const w = (c.width = c.clientWidth * 2);
        const h = (c.height = c.clientHeight * 2);
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#ff6a0a";
        const n = 32;
        const bw = w / n;
        for (let i = 0; i < n; i++) {
          const v = levels[levels.length - n + i] ?? 0;
          const bh = Math.max(4, Math.min(1, v * 9) * h);
          g.beginPath();
          g.roundRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, bh, bw * 0.3);
          g.fill();
        }
      }),
    [],
  );
  return <canvas ref={ref} aria-hidden className="h-10 min-w-[72px] flex-1" />;
}

export function TypeQuiz({ where }: { where: "processing" | "analysis" }) {
  const quiz = useFlow((s) => s.quiz);
  const ui = useFlow((s) => s.quizVoiceUi);
  const t = useT();
  const lang = useLang();
  const pending = useQuizPending();
  const quizMode = useQuizMode();
  // Голос — только в браузере и только в живом режиме: на сервере и в демо всегда тап.
  const canVoice = useSyncExternalStore(noop, voiceAvailable, () => false);
  const [picked, setPicked] = useState<number | null>(null);
  const idx = QUESTIONS.findIndex((q) => quiz[q.axis] === undefined);

  useEffect(() => {
    if (pending && idx >= 0) track("type_quiz_shown", { q: QUESTIONS[idx].axis, screen: where });
  }, [pending, idx, where]);

  if (!pending || idx < 0) return null;
  const q = QUESTIONS[idx];
  const left = QUESTIONS.length - idx;
  const intro = where === "processing" ? t.type.quiz.introProcessing : t.type.quiz.introAnalysis(left);
  const text = t.type.questions[q.axis];
  const v = t.type.voice;
  const here = ui.axis === q.axis;
  const phase = here ? ui.phase : "idle";
  const voiceView = canVoice && quizMode === "voice" && ui.tapAxis !== q.axis;
  const failed = here && ui.phase === "failed" ? ui.reason : undefined;
  const failText = failed === "mic" ? v.noMic : failed === "error" ? v.failed : failed ? v.notHeard : "";
  const live =
    phase === "starting" ? v.starting
    : phase === "listening" ? v.listening
    : phase === "recognising" ? v.recognising
    : phase === "matched" && ui.choice !== undefined ? v.srMatched(VOICE_OPTIONS[q.axis][ui.choice])
    : failText;

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    // Короткая пауза, чтобы выбор было видно, и следующий вопрос.
    setTimeout(() => {
      setPicked(null);
      answerQuiz(q.axis, q.values[i]);
    }, 280);
  };

  return (
    <div className="card px-5 py-4" data-testid="type-quiz" data-phase={phase} data-view={voiceView ? "voice" : "tap"}>
      <div className="flex items-center gap-3">
        <img src="/img/cat-headphones.webp" alt="" className="size-12 shrink-0 rounded-full bg-lilac object-cover object-top" />
        <p className="flex-1 text-[15px] font-extrabold leading-snug text-ink-soft">{intro}</p>
        <span className="shrink-0 rounded-full bg-cream-2 px-3 py-1 text-[14px] font-black tabular-nums">
          {idx + 1} / {QUESTIONS.length}
        </span>
      </div>
      {canVoice && (
        <div role="group" aria-label={v.modeLabel} className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-cream-2 p-1 text-[15px] font-extrabold">
          {(["voice", "tap"] as const).map((m) => (
            <button
              key={m}
              data-testid={`mode-${m}`}
              onClick={() => setQuizMode(m)}
              aria-pressed={(m === "voice") === voiceView}
              className={`min-h-10 rounded-full px-3 ${(m === "voice") === voiceView ? "btn-primary" : ""}`}
            >
              {m === "voice" ? v.modeVoice : v.modeTap}
            </button>
          ))}
        </div>
      )}
      <p key={q.axis} className="pop mt-3 text-[20px] font-black leading-snug">{text.text}</p>
      <p role="status" aria-live="polite" className="sr-only">{live}</p>

      {voiceView ? (
        <>
          <p className="mt-2 text-[14px] font-extrabold text-ink-soft">{v.sayIntro}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {VOICE_OPTIONS[q.axis].map((phrase, i) => {
              const hit = phase === "matched" && ui.choice === i;
              return (
                <li key={`${q.axis}-${i}`} data-hit={hit || undefined} className={`rounded-[22px] px-4 py-2.5 transition-colors ${hit ? "btn-primary pop" : "bg-cream-2"}`}>
                  <span className="flex items-center gap-2">
                    <span lang="en" className="flex-1 text-[17px] font-black leading-tight">{phrase}</span>
                    {hit && (
                      <span className="flex shrink-0 items-center gap-1 text-[14px] font-black">
                        <Icon name="check" className="size-5" /> {v.counted}
                      </span>
                    )}
                  </span>
                  {lang !== "en" && <span className={`mt-0.5 block text-[13px] font-bold leading-snug ${hit ? "text-white/90" : "text-ink-soft"}`}>{text.options[i]}</span>}
                </li>
              );
            })}
          </ul>
          {phase === "starting" || phase === "listening" ? (
            <div className="mt-3">
              <p className="mb-1.5 flex items-center gap-2 px-1 text-[14px] font-extrabold">
                <span className="size-3 shrink-0 animate-pulse rounded-full bg-[#ff3b30]" aria-hidden />
                {phase === "starting" ? v.starting : v.listening}
              </p>
              <div className="flex items-center gap-3 rounded-full bg-cream-2 py-2 pl-4 pr-2">
                <Wave />
                <button data-testid="voice-stop" onClick={stopVoiceAnswer} disabled={phase === "starting"} className="btn-primary h-11 shrink-0 rounded-full px-4 text-[15px] font-extrabold">
                  {v.stop}
                </button>
              </div>
            </div>
          ) : phase === "recognising" ? (
            <p className="mt-3 flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-cream-2 text-[16px] font-extrabold">
              <Spinner className="size-6 text-orange" /> {v.recognising}
            </p>
          ) : phase === "matched" ? (
            <p className="mt-3 flex min-h-[52px] items-center justify-center gap-2 text-center text-[15px] font-extrabold text-good">
              <Icon name="check" className="size-6" /> {ui.heard ? v.heard(ui.heard) : v.counted}
            </p>
          ) : (
            <>
              <div className="mt-3 flex gap-2">
                <button data-testid="voice-say" onClick={() => void startVoiceAnswer(q.axis)} className="btn-primary flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-[18px] font-extrabold">
                  <Icon name="mic" className="size-6" /> {v.say}
                </button>
                <button data-testid="voice-tap" onClick={() => showTap(q.axis)} className="btn-soft h-[52px] shrink-0 rounded-full px-4 text-[15px] font-extrabold">
                  {v.tap}
                </button>
              </div>
              <p className="mt-2 text-[13px] font-semibold leading-snug text-ink-soft">{v.bonus}</p>
            </>
          )}
          {(phase === "starting" || phase === "listening") && (
            <button onClick={() => showTap(q.axis)} className="mt-1 flex min-h-11 items-center text-[15px] font-extrabold text-ink-soft">
              {v.tap}
            </button>
          )}
        </>
      ) : (
        <>
          {failed && (
            <p className="mt-3 rounded-2xl bg-butter px-3 py-2 text-[15px] font-extrabold leading-snug" data-testid="quiz-fallback">
              {failText}
              {ui.heard && <span className="block text-[13px] font-bold text-ink-soft">{v.heard(ui.heard)}</span>}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2">
            {text.options.map((label, i) => (
              <button
                key={`${q.axis}-${i}`}
                onClick={() => pick(i)}
                className={`min-h-[52px] rounded-full px-5 py-2 text-left text-[17px] font-extrabold leading-tight ${picked === i ? "btn-primary" : "bg-cream-2 active:bg-line"} ${failed && picked === null ? "ring-2 ring-orange/70" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <button
        onClick={() => {
          cancelVoiceAnswer();
          skipQuiz();
        }}
        className="ml-auto mt-2 flex min-h-11 items-center text-[15px] font-extrabold text-ink-soft"
      >
        {t.type.quiz.skip}
      </button>
    </div>
  );
}
