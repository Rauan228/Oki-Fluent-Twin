"use client";

import { useEffect, useState } from "react";
import { answerQuiz, skipQuiz } from "@/lib/client/speakingType";
import { useT } from "@/lib/client/lang";
import { useFlow } from "@/lib/client/store";
import { track } from "@/lib/client/track";
import { QUESTIONS, SPEAKING_TYPE_ON } from "@/lib/speakingTypes";

// Опрос Speaking Type: 4 вопроса по одному тапу, пока готовится двойник. Всегда можно пропустить.

export function useQuizPending(): boolean {
  const quiz = useFlow((s) => s.quiz);
  const skipped = useFlow((s) => s.quizSkipped);
  return SPEAKING_TYPE_ON && !skipped && QUESTIONS.some((q) => quiz[q.axis] === undefined);
}

export function TypeQuiz({ where }: { where: "processing" | "analysis" }) {
  const quiz = useFlow((s) => s.quiz);
  const t = useT();
  const pending = useQuizPending();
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
    <div className="card px-5 py-4" data-testid="type-quiz">
      <div className="flex items-center gap-3">
        <img src="/img/cat-headphones.webp" alt="" className="size-12 shrink-0 rounded-full bg-lilac object-cover object-top" />
        <p className="flex-1 text-[15px] font-extrabold leading-snug text-ink-soft">{intro}</p>
        <span className="shrink-0 rounded-full bg-cream-2 px-3 py-1 text-[14px] font-black tabular-nums">
          {idx + 1} / {QUESTIONS.length}
        </span>
      </div>
      <p key={q.axis} className="pop mt-3 text-[20px] font-black leading-snug">{text.text}</p>
      <div className="mt-3 flex flex-col gap-2">
        {text.options.map((label, i) => (
          <button
            key={`${q.axis}-${i}`}
            onClick={() => pick(i)}
            className={`min-h-[52px] rounded-full px-5 py-2 text-left text-[17px] font-extrabold leading-tight ${picked === i ? "btn-primary" : "bg-cream-2 active:bg-line"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <button onClick={skipQuiz} className="ml-auto mt-2 flex min-h-11 items-center text-[15px] font-extrabold text-ink-soft">
        {t.type.quiz.skip}
      </button>
    </div>
  );
}
