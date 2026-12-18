"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Card, Icon, Screen, Spinner } from "@/components/ui";
import { loadTracker, preloadTracker, requestStream } from "@/lib/client/camera";
import { loadIntegrations } from "@/lib/client/pipeline";
import { flow, useFlow } from "@/lib/client/store";
import { randomPhraseId } from "@/lib/phrases";

// Согласие и доступы (R-5): чекбокс пустой, доступ запрашиваем только после явного согласия.
export default function ConsentPage() {
  const router = useRouter();
  const challenge = useFlow((s) => s.challenge);
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<"idle" | "asking" | "denied" | "unsupported">("idle");

  // Модель трекинга губ (~7 МБ) качаем и прогреваем, пока человек читает экран: к превью она уже готова.
  useEffect(preloadTracker, []);

  const enable = async () => {
    if (!agreed) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    setState("asking");
    void loadTracker().catch(() => undefined);
    void loadIntegrations();
    try {
      await requestStream();
      flow.resetResults({ mode: "live", consent: true, phraseId: challenge?.phraseId ?? randomPhraseId() });
      router.push("/record");
    } catch {
      setState("denied");
    }
  };

  return (
    <Screen back="/" title="Разреши запись">
      <img src="/img/cat-camera.webp" alt="" className="mx-auto -mb-8 w-[78%] max-w-[330px]" />
      <Card className="relative">
        <label className="flex cursor-pointer gap-4 px-5 py-5">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="peer sr-only" />
          <span
            className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border-[3px] transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-orange/40 ${agreed ? "border-orange bg-orange text-white" : "border-line bg-white"}`}
          >
            {agreed && <Icon name="check" className="size-6" />}
          </span>
          <span className="text-[19px] font-extrabold leading-snug">Даю согласие на обработку голоса и видео с помощью ИИ для создания двойника.</span>
        </label>
        <div className="flex items-center gap-3 border-t-2 border-line px-5 py-4 text-[16px] font-bold">
          <Icon name="lock" className="size-6 shrink-0" />
          <span>
            Запись и голос удаляются автоматически, максимум через 7 дней.{" "}
            <Link href="/privacy" className="underline decoration-2 underline-offset-2">
              Подробнее
            </Link>
          </span>
        </div>
      </Card>

      {state === "denied" && (
        <Card className="bg-butter px-5 py-4 text-[15px] font-bold leading-snug">
          Доступ к камере или микрофону запрещён. Открой настройки сайта (значок замка в адресной строке), разреши камеру и микрофон и
          нажми кнопку ещё раз. Или посмотри пример без камеры.
        </Card>
      )}
      {state === "unsupported" && (
        <Card className="bg-butter px-5 py-4 text-[15px] font-bold leading-snug">
          Браузер не даёт доступ к камере: открой страницу по HTTPS в Safari или Chrome. Пример без камеры работает везде.
        </Card>
      )}

      <div className="mt-auto flex flex-col gap-4 pt-2">
        <Btn onClick={enable} disabled={!agreed || state === "asking"} size="md" className="!h-[64px] !text-[20px]" icon={state === "asking" ? <Spinner className="size-6" /> : undefined}>
          Включить камеру и микрофон
        </Btn>
        <Link href="/demo" className="btn-soft mx-auto flex h-[52px] w-[86%] items-center justify-center gap-3 rounded-full text-[18px] font-extrabold">
          <Icon name="play" className="size-6 text-orange" />
          Посмотреть на примере
        </Link>
      </div>
    </Screen>
  );
}
