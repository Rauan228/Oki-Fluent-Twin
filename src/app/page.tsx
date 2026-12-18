"use client";

import { useRouter } from "next/navigation";
import { Challenge } from "@/components/landing/Challenge";
import { Hero } from "@/components/landing/Hero";
import { MotionLab } from "@/components/landing/MotionLab";
import { VoiceSwitch } from "@/components/landing/VoiceSwitch";
import { useLang } from "@/lib/client/lang";
import { flow } from "@/lib/client/store";

// Лендинг из четырёх сцен (docs/design/landing-redesign). Свой широкий макет, без <Screen>.
export default function Landing() {
  const router = useRouter();
  const lang = useLang();
  const start = () => {
    flow.resetResults({ mode: "live", challenge: undefined });
    router.push("/start");
  };
  return (
    <main data-ui-lang={lang} className="overflow-x-clip">
      <Hero onStart={start} />
      <MotionLab />
      <VoiceSwitch />
      <Challenge onStart={start} />
    </main>
  );
}
