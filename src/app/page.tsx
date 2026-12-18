"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Btn, Icon, Screen } from "@/components/ui";
import { flow } from "@/lib/client/store";

export default function Landing() {
  const router = useRouter();
  const start = () => {
    flow.resetResults({ mode: "live", challenge: undefined });
    router.push("/start");
  };
  return (
    <Screen>
      <div className="text-center text-white">
        <h1 className="title-shadow text-[44px] font-black leading-[1.02]" lang="en">
          Hear yourself
          <br />
          <span className="text-[64px] italic tracking-tight">fluent.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-[340px] text-[18px] font-bold leading-snug">
          Запиши 15 секунд на английском и услышь свой голос с более чётким произношением.
        </p>
      </div>

      <Link href="/demo" className="media-frame relative mt-2 grid grid-cols-2 gap-1.5" aria-label="Посмотреть пример">
        <figure className="overflow-hidden rounded-l-[22px] rounded-r-md bg-cream-2">
          <img src="/img/tile-you.webp" alt="Ты — с акцентом" className="aspect-[370/400] w-full object-cover object-top" />
          <figcaption className="py-2.5 text-center text-[19px] font-extrabold">Ты</figcaption>
        </figure>
        <figure className="overflow-hidden rounded-l-md rounded-r-[22px] bg-cream-2">
          <img src="/img/tile-twin.webp" alt="Твой двойник — без акцента" className="aspect-[370/400] w-full object-cover object-top" />
          <figcaption className="py-2.5 text-center text-[19px] font-extrabold">Твой двойник</figcaption>
        </figure>
        <span className="absolute left-1/2 top-[calc(100%-82px)] grid size-[72px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-cream text-orange shadow-[0_5px_0_#dccbb5]">
          <Icon name="play" className="size-9" />
        </span>
      </Link>

      <div className="mt-3 flex flex-col gap-4">
        <Btn onClick={start} icon={<Icon name="mic" className="size-7" />}>
          Услышать себя fluent
        </Btn>
        <Link href="/demo" className="btn-soft mx-auto flex h-[52px] w-[86%] items-center justify-center gap-3 rounded-full text-[18px] font-extrabold">
          <Icon name="play" className="size-6 text-orange" />
          Посмотреть на примере
        </Link>
      </div>
    </Screen>
  );
}
