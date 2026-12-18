"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TypeQuiz } from "@/components/type/TypeQuiz";
import { ProcessingScene, type SceneId } from "@/components/processing/ProcessingScene";
import { ProcessingSteps, type StepState, type StepView } from "@/components/processing/ProcessingSteps";
import { Btn, Card, Icon, Screen } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { flow, useFlow } from "@/lib/client/store";
import { voiceEngaged } from "@/lib/client/voiceAnswer";

// Обработка: слушаем звуки → смотрим на губы → готовим двойника. В разбор уходим, не дожидаясь двойника.
// Сцена с котом и шаги следуют за настоящими этапами конвейера из стора; таймеры — только пауза, чтобы этап «губы»
// (на клиенте он мгновенный) успел прочитаться, и переход в разбор.
const LIPS_MS = 1100;
const NAV_MS = 2600;
// Пример («Посмотреть на примере») приходит с готовыми ответами: показываем те же этапы коротким повтором.
const DEMO_LISTEN_MS = 1700;
const DEMO_TWIN_MS = 900;
const DEMO_NAV_MS = 3000;

export default function ProcessingPage() {
  const router = useRouter();
  const t = useT();
  const hasRecording = useFlow((s) => Boolean(s.recording));
  const demo = useFlow((s) => s.mode === "demo");
  const phraseId = useFlow((s) => s.phraseId);
  const assess = useFlow((s) => s.assess);
  const twin = useFlow((s) => s.twin.status);
  const video = useFlow((s) => s.video.status);
  const [lipsDone, setLipsDone] = useState(false);
  const [demoHeard, setDemoHeard] = useState(false);
  const [demoTwin, setDemoTwin] = useState(false);
  // Разбор готов, пока человек отвечает голосом: не уводим посреди ответа, а показываем «Разбор готов».
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!hasRecording) router.replace("/");
  }, [hasRecording, router]);

  useEffect(() => {
    if (!demo) return;
    const id = setTimeout(() => setDemoHeard(true), DEMO_LISTEN_MS);
    return () => clearTimeout(id);
  }, [demo]);

  const assessDone = assess.status === "done" && (!demo || demoHeard);

  useEffect(() => {
    if (!assessDone) return;
    const a = setTimeout(() => setLipsDone(true), LIPS_MS);
    const b = setTimeout(
      () => {
        if (voiceEngaged()) setHeld(true);
        else router.push("/analysis");
      },
      demo ? DEMO_NAV_MS : NAV_MS,
    );
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [assessDone, demo, router]);

  useEffect(() => {
    if (!demo || !lipsDone) return;
    const id = setTimeout(() => setDemoTwin(true), DEMO_TWIN_MS);
    return () => clearTimeout(id);
  }, [demo, lipsDone]);

  const failed = assess.status === "error";
  const twinStatus = demo ? (demoTwin ? "done" : "pending") : twin;
  const listen: StepState = failed ? "fail" : assessDone ? "done" : "active";
  const lips: StepState = lipsDone ? "done" : assessDone ? "active" : "todo";
  const twinState: StepState = twinStatus === "done" ? "done" : twinStatus === "error" ? "skip" : lipsDone ? "active" : "todo";
  const scene: SceneId = !assessDone ? "listen" : !lipsDone ? "analyze" : twinState === "active" ? "twin" : "done";
  const videoBusy = video === "uploading" || video === "pending";

  const tp = t.processing;
  const twinHints =
    twinState === "active"
      ? videoBusy
        ? [tp.twinHint, tp.videoHint]
        : [tp.twinHint]
      : twinState === "skip"
        ? [tp.twinLater]
        : scene === "done" && !held
          ? [tp.doneHint]
          : scene === "done" && videoBusy
            ? [tp.videoHint]
            : undefined;
  const steps: StepView[] = [
    { id: "listen", label: tp.listen, state: listen, hints: listen === "active" ? [phraseId === "th" ? tp.listenTh : tp.listenWv, tp.listenMore] : undefined },
    { id: "lips", label: tp.lips, state: lips, hints: lips === "active" ? [tp.lipsHint, tp.dnaHint] : undefined },
    { id: "twin", label: tp.twin, state: twinState, hints: twinHints },
  ];
  const finished = steps.every((x) => x.state === "done" || x.state === "skip");

  return (
    <Screen back="/record" title={tp.title}>
      <div className="relative mx-auto -mb-[14%] -mt-3 w-[84%] max-w-[330px]">
        <ProcessingScene scene={scene} live={!failed} phraseId={phraseId} />
      </div>
      <ProcessingSteps steps={steps} finished={finished} />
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
