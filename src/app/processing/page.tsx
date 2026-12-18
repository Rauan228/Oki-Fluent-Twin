"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TypeQuiz } from "@/components/type/TypeQuiz";
import { Btn, Card, CircleCheck, Icon, Screen } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { flow, useFlow } from "@/lib/client/store";
import { voiceEngaged } from "@/lib/client/voiceAnswer";

// Обработка: слушаем звуки → смотрим на губы → готовим двойника. В разбор уходим, не дожидаясь двойника.
export default function ProcessingPage() {
  const router = useRouter();
  const t = useT();
  const hasRecording = useFlow((s) => Boolean(s.recording));
  const assess = useFlow((s) => s.assess);
  const twin = useFlow((s) => s.twin.status);
  const [lipsDone, setLipsDone] = useState(false);
  // Разбор готов, пока человек отвечает голосом: не уводим посреди ответа, а показываем «Разбор готов».
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!hasRecording) router.replace("/");
  }, [hasRecording, router]);

  useEffect(() => {
    if (assess.status !== "done") return;
    // Губы считаются на клиенте мгновенно; короткая пауза, чтобы шаги читались по очереди.
    const a = setTimeout(() => setLipsDone(true), 700);
    const b = setTimeout(() => {
      if (voiceEngaged()) setHeld(true);
      else router.push("/analysis");
    }, 1500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [assess.status, router]);

  const listen = assess.status === "done" ? "done" : "active";
  const lips = lipsDone ? "done" : assess.status === "done" ? "active" : "todo";
  const twinState = twin === "done" ? "done" : lipsDone ? "active" : "todo";
  const progress = (Number(listen === "done") + Number(lipsDone) + Number(twin === "done")) / 3;

  return (
    <Screen back="/record" title={t.processing.title}>
      <div className="relative mx-auto -mb-10 w-[80%] max-w-[340px]">
        <img src="/img/cat-headphones.webp" alt="" className="w-full" />
        <span className="scan-line absolute inset-x-[18%] top-[52%] h-[3px] rounded-full bg-[#7dffa0] shadow-[0_0_14px_#5ef08a]" />
      </div>
      <Card className="relative px-5 py-3">
        {[
          ["listen", t.processing.listen, listen],
          ["lips", t.processing.lips, lips],
          ["twin", t.processing.twin, twinState],
        ].map(([id, label, st], i) => (
          <div key={id} className={`flex items-center gap-4 py-3.5 ${i ? "border-t-2 border-line" : ""}`}>
            <CircleCheck state={st as "done" | "active" | "todo"} />
            <span className="text-[21px] font-extrabold">{label}</span>
          </div>
        ))}
        <div className="mb-2 mt-3 h-3 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-orange transition-[width] duration-700" style={{ width: `${Math.max(8, progress * 100)}%` }} />
        </div>
      </Card>
      {held && (
        <div className="card pop px-5 py-4" data-testid="analysis-ready">
          <div className="flex items-center gap-3" role="status" aria-live="polite">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-good text-white">
              <Icon name="check" className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[19px] font-black leading-tight">{t.processing.ready}</p>
              <p className="text-[14px] font-bold leading-snug text-ink-soft">{t.processing.readyHint}</p>
            </div>
          </div>
          <Btn size="md" className="mt-3" onClick={() => router.push("/analysis")}>
            {t.processing.openAnalysis}
          </Btn>
        </div>
      )}
      {assess.status !== "error" && <TypeQuiz where="processing" />}
      {assess.status === "error" && (
        <Card className="bg-butter px-5 py-4 text-[16px] font-bold">
          {assess.error === "no-speech" ? t.processing.noSpeech : t.processing.failed}
          <Btn
            className="mt-3"
            size="md"
            onClick={() => {
              flow.resetResults();
              router.push("/record");
            }}
          >
            {t.common.retake}
          </Btn>
        </Card>
      )}
    </Screen>
  );
}
