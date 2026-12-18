"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Btn, Icon } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { useReveal } from "./motion";

// Положение карточек снято с 04-challenge.png: блок 830×800, проценты от него.
// --fx/--fy — сдвиг в общую стопку (в долях своей карточки), откуда они расходятся веером.
const CLIPS = [
  { key: "after", img: "/img/landing/clip-after.webp", w: 332, h: 576, bg: "bg-[#fed64f]", left: 39.32, top: 8.65, width: 44.7, height: 76.9, rot: "6.86deg", fx: "-37.3%", fy: "6.4%", d: "0.25s" },
  { key: "before", img: "/img/landing/clip-before.webp", w: 319, h: 576, bg: "bg-[#73dcba]", left: 8.08, top: 18.25, width: 43.37, height: 77, rot: "-10.56deg", fx: "35.1%", fy: "-6.2%", d: "0.2s" },
];

export function Challenge({ onStart }: { onStart: () => void }) {
  const [fan, shown] = useReveal<HTMLDivElement>(0.35);
  const t = useT();
  return (
    <section id="challenge" className="relative scroll-mt-4 overflow-hidden bg-[#e5d4fb] px-4 pb-[150px] pt-8 sm:pb-[190px] lg:pb-[13vw] lg:pt-[3vw]">
      <img src="/img/landing/cloud-lilac.webp" alt="" aria-hidden width={167} height={71} className="floaty pointer-events-none absolute left-[13%] top-[3%] w-[110px] lg:w-[9vw]" />
      <img src="/img/landing/cloud-lilac.webp" alt="" aria-hidden width={167} height={71} className="floaty pointer-events-none absolute right-[4%] top-[8%] hidden w-[100px] -scale-x-100 [animation-delay:1.6s] sm:block lg:w-[10vw]" />

      <div className="relative mx-auto grid max-w-[1320px] items-center gap-6 lg:grid-cols-[46fr_44fr] lg:gap-[4vw]">
        <div className="mx-auto w-full max-w-[440px] text-center sm:max-w-[560px] lg:order-2 lg:max-w-none lg:text-left">
          <h2 className="text-[44px] font-black leading-[0.98] tracking-tight text-ink sm:text-[56px] lg:text-[clamp(52px,6vw,112px)]">{t.landing.challenge.title}</h2>
          <p className="mt-4 text-[18px] font-extrabold leading-snug text-ink lg:mt-[1.6vw] lg:text-[clamp(18px,2vw,36px)]">
            {t.landing.challenge.sub}
          </p>
          <div className="mt-6 flex flex-col gap-4 lg:mt-[2.6vw] lg:flex-row lg:gap-[1.2vw]">
            <Btn onClick={onStart} className="lg:h-[clamp(56px,4.6vw,84px)] lg:w-auto lg:px-[2.4vw] lg:text-[clamp(17px,1.65vw,30px)]">
              {t.landing.challenge.create}
            </Btn>
            <Link
              href="/demo"
              className="btn-soft flex h-[56px] items-center justify-center gap-3 whitespace-nowrap rounded-full px-6 text-[19px] font-extrabold lg:h-[clamp(56px,4.6vw,84px)] lg:px-[2.2vw] lg:text-[clamp(17px,1.65vw,30px)]"
            >
              {t.landing.example}
            </Link>
          </div>
        </div>

        {/* Два ролика 9:16: при появлении расходятся из стопки, значок ссылки вылетает по дуге. */}
        <div
          ref={fan}
          role="img"
          aria-label={t.landing.challenge.fanLabel}
          className={`ld-scene relative mx-auto aspect-[830/800] w-full max-w-[480px] [container-type:inline-size] lg:order-1 lg:max-w-[620px] ${shown ? "is-in" : ""}`}
        >
          {/* Жёлтые штрихи у переднего ролика. */}
          <svg aria-hidden viewBox="0 0 830 800" className="absolute inset-0 size-full overflow-visible">
            {[
              ["M64 92 L92 130", "0.9s"],
              ["M120 70 L128 116", "1s"],
              ["M20 150 L66 160", "1.1s"],
            ].map(([d, delay]) => (
              <path key={d} d={d} className="ld-spark [transform-box:fill-box] [transform-origin:center]" style={{ "--d": delay } as CSSProperties} stroke="#fde27a" strokeWidth="16" strokeLinecap="round" fill="none" />
            ))}
            <mask id="ld-arc-mask">
              <path d="M716 300 C786 282 806 232 778 182" className="ld-arc" pathLength={1} strokeDasharray="1" stroke="#fff" strokeWidth="12" fill="none" />
            </mask>
            <path d="M716 300 C786 282 806 232 778 182" mask="url(#ld-arc-mask)" stroke="#fff" strokeWidth="5" strokeDasharray="10 10" strokeLinecap="round" fill="none" />
          </svg>

          {CLIPS.map((c) => (
            <div
              key={c.key}
              className="ld-clip absolute"
              style={{ left: `${c.left}%`, top: `${c.top}%`, width: `${c.width}%`, height: `${c.height}%`, "--rot": c.rot, "--fx": c.fx, "--fy": c.fy, "--d": c.d } as CSSProperties}
            >
              <div className="size-full rounded-[4.4cqw] bg-cream p-[2.2cqw] shadow-[0_1cqw_0_#d8c6ea,0_3cqw_5cqw_rgb(90_50_150/0.22)]">
                <div className={`relative size-full overflow-hidden rounded-[3cqw] ${c.bg}`}>
                  <img src={c.img} alt={c.key === "after" ? t.landing.challenge.afterAlt : t.landing.challenge.beforeAlt} width={c.w} height={c.h} loading="lazy" decoding="async" className="size-full object-cover" />
                  <span className="absolute left-[7%] top-[5%] rounded-full bg-cream px-[2.6cqw] py-[0.9cqw] text-[max(12px,4.2cqw)] font-extrabold leading-tight text-ink shadow-[0_0.5cqw_0_rgb(0_0_0/0.08)]">{c.key === "after" ? t.common.after : t.common.before}</span>
                  <span className="absolute bottom-[3.5%] right-[7%] text-[max(12px,4.6cqw)] font-black text-white [text-shadow:0_0.3cqw_0.6cqw_rgb(0_0_0/0.18)]">Oki</span>
                </div>
              </div>
            </div>
          ))}

          {/* Значок ссылки в пузыре. */}
          <div aria-hidden className="ld-fly absolute left-[80%] top-[2%] w-[18.5%]">
            <svg viewBox="0 0 160 140" className="block w-full overflow-visible drop-shadow-[0_0.6cqw_0_rgb(200_67_0/0.2)]">
              <path d="M26 132 L40 96 L70 112 Z" fill="#fdf5ea" stroke="#f47a14" strokeWidth="7" strokeLinejoin="round" />
              <ellipse cx="88" cy="64" rx="66" ry="58" fill="#fdf5ea" stroke="#f47a14" strokeWidth="7" />
              <path d="M36 122 L44 100 L64 110 Z" fill="#fdf5ea" />
            </svg>
            <Icon name="link" className="absolute left-[28%] top-[13%] size-[56%] text-orange" />
          </div>
        </div>
      </div>

      {/* Лужайка с ромашками. */}
      <img src="/img/landing/meadow.webp" alt="" aria-hidden width={1440} height={233} loading="lazy" decoding="async" className="pointer-events-none absolute inset-x-0 bottom-0 h-[110px] w-full object-cover object-top sm:h-[140px] lg:h-[9.5vw]" />
    </section>
  );
}
