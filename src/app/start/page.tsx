"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Card, Icon, Pill, Screen, Spinner } from "@/components/ui";
import { loadTracker, preloadTracker, requestStream } from "@/lib/client/camera";
import { useT } from "@/lib/client/lang";
import { loadIntegrations } from "@/lib/client/pipeline";
import { flow, useFlow } from "@/lib/client/store";
import { randomPhraseId } from "@/lib/phrases";

// Согласие и доступы (R-5): чекбокс пустой, доступ запрашиваем только после явного согласия.
export default function ConsentPage() {
  const router = useRouter();
  const t = useT();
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
    <Screen back={challenge ? `/c/${challenge.id}` : "/"} title={t.start.title} badge={challenge ? <Pill>⚔️ {t.challenge.fromFriend(challenge.name)}</Pill> : undefined}>
      <img src="/img/cat-camera.webp" alt="" className="mx-auto -mb-8 w-[78%] max-w-[330px]" />
      <Card className="relative">
        <label className="flex cursor-pointer gap-4 px-5 py-5">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="peer sr-only" />
          <span
            className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border-[3px] transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-orange/40 ${agreed ? "border-orange bg-orange text-white" : "border-line bg-white"}`}
          >
            {agreed && <Icon name="check" className="size-6" />}
          </span>
          <span className="text-[19px] font-extrabold leading-snug">{t.start.consent}</span>
        </label>
        <div className="flex items-center gap-3 border-t-2 border-line px-5 py-4 text-[16px] font-bold">
          <Icon name="lock" className="size-6 shrink-0" />
          <span>
            {t.start.retention}{" "}
            <Link href="/privacy" className="underline decoration-2 underline-offset-2">
              {t.start.more}
            </Link>
          </span>
        </div>
      </Card>

      {state === "denied" && (
        <Card className="bg-butter px-5 py-4 text-[15px] font-bold leading-snug">
          {t.start.denied}
        </Card>
      )}
      {state === "unsupported" && (
        <Card className="bg-butter px-5 py-4 text-[15px] font-bold leading-snug">
          {t.start.unsupported}
        </Card>
      )}

      <div className="mt-auto flex flex-col gap-4 pt-2">
        <Btn onClick={enable} disabled={!agreed || state === "asking"} size="md" className="!h-[64px] !text-[20px]" icon={state === "asking" ? <Spinner className="size-6" /> : undefined}>
          {t.start.enable}
        </Btn>
        <Link href="/demo" className="btn-soft mx-auto flex h-[52px] w-[86%] items-center justify-center gap-3 rounded-full text-[18px] font-extrabold">
          <Icon name="play" className="size-6 text-orange" />
          {t.common.seeExample}
        </Link>
      </div>
    </Screen>
  );
}
