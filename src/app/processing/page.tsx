"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TypeQuiz } from "@/components/type/TypeQuiz";
import { Btn, Card, CircleCheck, Screen } from "@/components/ui";
import { flow, useFlow } from "@/lib/client/store";

// Обработка: слушаем звуки → смотрим на губы → готовим двойника. В разбор уходим, не дожидаясь двойника.
export default function ProcessingPage() {
  const router = useRouter();
  const hasRecording = useFlow((s) => Boolean(s.recording));
  const assess = useFlow((s) => s.assess);
  const twin = useFlow((s) => s.twin.status);
  const [lipsDone, setLipsDone] = useState(false);

  useEffect(() => {
    if (!hasRecording) router.replace("/");
  }, [hasRecording, router]);

  useEffect(() => {
    if (assess.status !== "done") return;
    // Губы считаются на клиенте мгновенно; короткая пауза, чтобы шаги читались по очереди.
    const a = setTimeout(() => setLipsDone(true), 700);
    const b = setTimeout(() => router.push("/analysis"), 1500);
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
    <Screen back="/record" title={<>Разбираем<br />произношение</>}>
      <div className="relative mx-auto -mb-10 w-[80%] max-w-[340px]">
        <img src="/img/cat-headphones.webp" alt="" className="w-full" />
        <span className="scan-line absolute inset-x-[18%] top-[52%] h-[3px] rounded-full bg-[#7dffa0] shadow-[0_0_14px_#5ef08a]" />
      </div>
      <Card className="relative px-5 py-3">
        {[
          ["Слушаем звуки", listen],
          ["Смотрим на губы", lips],
          ["Готовим двойника", twinState],
        ].map(([label, st], i) => (
          <div key={label} className={`flex items-center gap-4 py-3.5 ${i ? "border-t-2 border-line" : ""}`}>
            <CircleCheck state={st as "done" | "active" | "todo"} />
            <span className="text-[21px] font-extrabold">{label}</span>
          </div>
        ))}
        <div className="mb-2 mt-3 h-3 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-orange transition-[width] duration-700" style={{ width: `${Math.max(8, progress * 100)}%` }} />
        </div>
      </Card>
      {assess.status !== "error" && <TypeQuiz where="processing" />}
      {assess.status === "error" && (
        <Card className="bg-butter px-5 py-4 text-[16px] font-bold">
          {assess.error === "no-speech" ? "Не расслышали речь. Перезапиши фразу чуть громче." : "Не получилось разобрать запись. Попробуй ещё раз."}
          <Btn
            className="mt-3"
            size="md"
            onClick={() => {
              flow.resetResults();
              router.push("/record");
            }}
          >
            Перезаписать
          </Btn>
        </Card>
      )}
    </Screen>
  );
}
