"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import { LangSwitch } from "@/components/LangSwitch";
import { Btn, Icon } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { scrollToId, useReducedMotion, useReveal } from "./motion";

const NAV = ["how", "voice", "challenge"] as const;

// Край кремовой волны внизу 01-hero.png (координаты кадра).
const WAVE = "M0 893 C120 866 230 868 330 884 S520 916 640 916 S900 884 1060 866 S1300 848 1420 860 S1600 884 1672 902 V941 H0 Z";

// Координаты слоёв — в процентах кадра 1672×941 (01-hero.png), чтобы кот, блик и «Wow!» совпадали с фоном.
export function Hero({ onStart }: { onStart: () => void }) {
  const root = useRef<HTMLElement>(null);
  const [stage, shown] = useReveal<HTMLDivElement>(0.25);
  const reduce = useReducedMotion();
  const t = useT();

  // Лёгкий параллакс: облака быстрее, небо с лужайкой медленнее. Пишем transform прямо слоям в rAF:
  // CSS-переменная на секции пересчитывала бы стили всего героя на каждом кадре прокрутки.
  useEffect(() => {
    const el = root.current;
    if (!el || reduce) return;
    const layers = [...el.querySelectorAll<HTMLElement>(".ld-par-slow, .ld-par-fast")].map((l) => ({ l, k: l.classList.contains("ld-par-fast") ? -0.22 : 0.1 }));
    let height = el.offsetHeight;
    const ro = new ResizeObserver(() => (height = el.offsetHeight));
    ro.observe(el);
    let raf = 0;
    let last = -1;
    const apply = () => {
      raf = 0;
      const y = Math.round(window.scrollY);
      if (y === last || (y >= height * 1.3 && last >= height * 1.3)) return;
      last = y;
      for (const { l, k } of layers) l.style.transform = `translate3d(0, ${(y * k).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const { l } of layers) l.style.removeProperty("transform");
    };
  }, [reduce]);

  return (
    <section ref={root} className="relative overflow-hidden bg-[linear-gradient(180deg,#1896f4_0%,#26a2f8_45%,#5ec4fd_100%)] lg:aspect-[1672/941]">
      {/* Навигация по сценам. */}
      <nav className="absolute inset-x-0 top-0 z-30 px-4 pt-[max(14px,env(safe-area-inset-top))] lg:px-[3.9%] lg:pt-[1.1%]" aria-label={t.landing.navLabel}>
        <div className="card mx-auto flex h-[56px] max-w-[440px] items-center justify-between rounded-full px-5 md:max-w-none lg:h-[clamp(56px,4.6vw,84px)] lg:rounded-[clamp(24px,2vw,36px)] lg:px-[2.2vw]">
          <Link href="/" className="min-w-0 truncate whitespace-nowrap text-[22px] font-black tracking-tight lg:text-[clamp(22px,1.95vw,34px)]">
            <span className="text-orange-deep">Oki</span> <span className="text-ink">Fluent Twin</span>
          </Link>
          <div className="flex shrink-0 items-center gap-[clamp(20px,4vw,72px)]">
            {NAV.map((id) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToId(id, reduce);
                }}
                className="hidden text-[16px] font-extrabold text-ink transition-colors hover:text-orange-deep md:inline lg:text-[clamp(16px,1.3vw,22px)]"
              >
                {t.landing.nav[id]}
              </a>
            ))}
            <LangSwitch className="-mr-2 lg:mr-0" />
          </div>
        </div>
      </nav>

      {/* Облака поверх неба — двигаются быстрее фона. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[5]">
        <span className="ld-par-fast absolute left-[2%] top-[15%] block w-[26%] max-w-[130px] lg:left-[35%] lg:top-[13%] lg:w-[8%] lg:max-w-none">
          <img src="/img/landing/cloud-sky.webp" alt="" width={224} height={90} className="floaty w-full" />
        </span>
        <span className="ld-par-fast absolute right-[2%] top-[33%] block w-[22%] max-w-[110px] lg:left-[3%] lg:right-auto lg:top-[70%] lg:w-[6%] lg:max-w-none">
          <img src="/img/landing/cloud-sky.webp" alt="" width={224} height={90} className="floaty w-full -scale-x-100 opacity-90 [animation-delay:1.4s]" />
        </span>
      </div>

      {/* Заголовок, текст и обе кнопки — первыми, на телефоне над иллюстрацией. */}
      <div className="relative z-20 mx-auto max-w-[440px] px-4 pt-[104px] text-center sm:max-w-[560px] lg:absolute lg:left-[4.4%] lg:top-[17%] lg:mx-0 lg:w-[45%] lg:max-w-none lg:p-0 lg:text-left">
        <h1 className="title-shadow font-black leading-[0.98] text-white" lang="en">
          <span className="block text-[48px] tracking-tight sm:text-[64px] lg:text-[5.75vw]">Hear yourself</span>
          <span className="block pr-2 text-[68px] italic tracking-tight text-butter sm:text-[88px] lg:text-[7.7vw]">fluent.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-[360px] text-[18px] font-extrabold leading-snug text-cream sm:max-w-[440px] lg:mx-0 lg:mt-[1.6vw] lg:max-w-[34vw] lg:text-[clamp(17px,1.75vw,32px)]">
          {t.landing.heroLead}
        </p>
        <div className="mt-6 flex flex-col gap-4 lg:mt-[2.6vw] lg:flex-row lg:gap-[1.2vw]">
          <Btn onClick={onStart} icon={<Icon name="mic" className="size-7 lg:size-[1.9vw]" />} className="lg:h-[clamp(56px,4.4vw,80px)] lg:w-auto lg:px-[2vw] lg:text-[clamp(17px,1.45vw,26px)]">
            {t.landing.heroRecord}
          </Btn>
          <Link
            href="/demo"
            className="btn-soft flex h-[56px] items-center justify-center gap-3 rounded-full px-6 text-[19px] font-extrabold lg:h-[clamp(56px,4.4vw,80px)] lg:px-[2vw] lg:text-[clamp(17px,1.45vw,26px)]"
          >
            <Icon name="play" className="size-6 text-orange lg:size-[1.6vw]" />
            {t.landing.example}
          </Link>
        </div>
      </div>

      {/* Сцена: фон без текста, отдельный кот, маска стекла для блика и живой пузырь. На телефоне — правая часть кадра. */}
      <div className="relative z-10 mt-6 aspect-[972/841] overflow-hidden [mask-image:linear-gradient(180deg,transparent,#000_14%)] lg:absolute lg:inset-0 lg:mt-0 lg:aspect-auto lg:[mask-image:none]">
        <div
          ref={stage}
          role="img"
          aria-label={t.landing.heroScene}
          className={`ld-scene ld-par-slow absolute left-[-72.02%] top-[-11.89%] w-[172.02%] [container-type:inline-size] lg:left-0 lg:top-0 lg:w-full ${shown ? "is-in" : ""}`}
        >
          <img src="/img/landing/hero-bg.webp" alt="" width={1672} height={941} className="block aspect-[1672/941] w-full" fetchPriority="high" />
          <img src="/img/landing/hero-cat.webp" alt="" width={416} height={601} decoding="async" className="ld-lean absolute left-[43.24%] top-[24.02%] w-[24.88%]" />
          <div aria-hidden className="ld-glint absolute left-[69.74%] top-[16.47%] h-[63.23%] w-[20.75%] overflow-hidden" />
          {/* Говорит кот перед зеркалом: хвост пузыря смотрит на его рот, штрихи речи уходят ото рта к зеркалу. */}
          <svg aria-hidden viewBox="0 0 1672 941" className="pointer-events-none absolute inset-0 size-full overflow-visible">
            <mask id="ld-speech-mask">
              <path d="M1098 488 C1150 502 1200 494 1240 472" className="ld-speech" pathLength={1} strokeDasharray="1" stroke="#fff" strokeWidth="14" fill="none" />
            </mask>
            <path d="M1098 488 C1150 502 1200 494 1240 472" mask="url(#ld-speech-mask)" stroke="#fff" strokeWidth="6" strokeDasharray="9 11" strokeLinecap="round" fill="none" />
          </svg>
          <div aria-hidden className="ld-bubble absolute left-[66.87%] top-[20.83%] w-[10.53%]">
            <svg viewBox="0 0 176 150" className="block w-full overflow-visible drop-shadow-[0_0.25cqw_0_rgb(200_67_0/0.25)]">
              <path d="M28 104 L9 159 L57 115 Z" fill="#fdf5ea" stroke="#f47a14" strokeWidth="6" strokeLinejoin="round" />
              <ellipse cx="90" cy="62" rx="83" ry="57" fill="#fdf5ea" stroke="#f47a14" strokeWidth="6" />
              <path d="M32 100 L15 150 L53 111 Z" fill="#fdf5ea" />
            </svg>
            <span lang="en" className="absolute inset-x-0 top-[17%] -rotate-6 pl-[4%] text-center text-[2.45cqw] font-black leading-none text-ink">
              Wow!
            </span>
          </div>
          <svg aria-hidden viewBox="0 0 120 130" className="absolute left-[90.4%] top-[12.6%] w-[7%] overflow-visible">
            {[
              ["M44 14 L30 50", "2.05s"],
              ["M104 34 L64 58", "2.15s"],
              ["M108 92 L66 96", "2.25s"],
            ].map(([d, delay]) => (
              <path key={d} d={d} className="ld-spark origin-center [transform-box:fill-box]" style={{ "--d": delay } as CSSProperties} stroke="#fde27a" strokeWidth="15" strokeLinecap="round" fill="none" />
            ))}
          </svg>
        </div>
        {/* Волна не двигается: при прокрутке лужайка уезжает под неё, шва со следующей секцией нет. */}
        <svg aria-hidden viewBox="0 0 1672 941" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 hidden size-full lg:block">
          <path d={WAVE} fill="#fdf2e1" />
        </svg>
        <svg aria-hidden viewBox="700 100 972 841" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full lg:hidden">
          <path d={WAVE} fill="#fdf2e1" />
        </svg>
      </div>
    </section>
  );
}
