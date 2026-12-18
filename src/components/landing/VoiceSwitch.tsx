"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { PHRASES } from "@/lib/phrases";
import { useReducedMotion, useReveal } from "./motion";

type Side = "orig" | "twin";

// Огибающие громкости демо-файлов (36 полос, посчитаны из public/demo/original.mp4 и twin.wav).
const PEAKS: Record<Side, number[]> = {
  orig: [0.08, 0.08, 0.08, 0.74, 0.65, 0.66, 0.65, 0.39, 0.92, 0.15, 0.77, 1, 0.3, 0.53, 0.11, 0.98, 0.79, 0.09, 0.08, 0.82, 0.77, 0.09, 0.94, 0.9, 0.08, 0.14, 0.97, 0.69, 0.08, 0.83, 0.58, 0.08, 0.08, 0.08, 0.08, 0.08],
  twin: [0.47, 1, 0.91, 0.85, 0.56, 0.19, 0.08, 0.08, 0.32, 0.97, 0.66, 0.75, 0.56, 0.9, 0.57, 0.68, 0.32, 0.71, 0.73, 0.34, 0.51, 0.46, 0.23, 0.45, 0.78, 0.87, 0.89, 0.51, 0.82, 0.99, 0.7, 0.71, 0.87, 0.88, 0.55, 0.22],
};

const CARDS: { side: Side; src: string; img: string; w: number; h: number; bg: string; wave: string }[] = [
  { side: "orig", src: "/demo/original.mp4", img: "/img/landing/voice-original.webp", w: 598, h: 354, bg: "bg-[#41d3d7]", wave: "bg-[#36c6c4]" },
  { side: "twin", src: "/demo/twin.wav", img: "/img/landing/voice-twin.webp", w: 618, h: 358, bg: "bg-[#fee269]", wave: "bg-orange" },
];

export function VoiceSwitch() {
  const [scene, shown] = useReveal<HTMLDivElement>(0.35);
  const reduce = useReducedMotion();
  const t = useT();
  const audio = useRef<Record<Side, HTMLAudioElement | null>>({ orig: null, twin: null });
  const cards = useRef<Record<Side, HTMLDivElement | null>>({ orig: null, twin: null });
  const grid = useRef<HTMLDivElement>(null);
  // До появления рамка стоит на оригинале и переезжает к двойнику — как в раскадровке.
  const [active, setActive] = useState<Side>("twin");
  const [intro, setIntro] = useState(true);
  const [playing, setPlaying] = useState<Side | null>(null);
  const [progress, setProgress] = useState<Record<Side, number>>({ orig: 0, twin: 0 });
  const halo = useRef<HTMLSpanElement>(null);

  const shownSide: Side = intro && !reduce ? "orig" : active;

  // Рамка: меряем активную карточку и переносим к ней один и тот же элемент.
  const place = useCallback(() => {
    const el = cards.current[shownSide];
    const h = halo.current;
    if (!el || !h) return;
    h.style.width = `${el.offsetWidth}px`;
    h.style.height = `${el.offsetHeight}px`;
    h.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`;
  }, [shownSide]);
  useLayoutEffect(place, [place]);
  useEffect(() => {
    const ro = new ResizeObserver(place);
    if (grid.current) ro.observe(grid.current);
    return () => ro.disconnect();
  }, [place]);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setIntro(false), 700);
    return () => clearTimeout(id);
  }, [shown]);

  // Индикатор на волне следует за воспроизведением.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = audio.current[playing];
      if (el && el.duration) setProgress((p) => ({ ...p, [playing]: el.currentTime / el.duration }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Звук — только по нажатию; переключение останавливает предыдущий фрагмент.
  const toggle = (side: Side) => {
    const el = audio.current[side];
    const other = side === "orig" ? "twin" : "orig";
    const o = audio.current[other];
    setIntro(false);
    setActive(side);
    if (!el) return;
    if (playing === side) {
      el.pause();
      return;
    }
    if (o) {
      o.pause();
      o.currentTime = 0;
    }
    setProgress((p) => ({ ...p, [other]: 0 }));
    if (el.ended) el.currentTime = 0;
    el.play().catch(() => setPlaying(null));
  };

  return (
    <section id="voice" className="relative scroll-mt-4 overflow-hidden bg-[linear-gradient(180deg,#96efdf_0%,#adf7e5_100%)] px-4 pb-32 pt-8 lg:pb-[10vw] lg:pt-[3vw]">
      {/* Мягкая рябь на фоне. */}
      <svg aria-hidden viewBox="0 0 1440 600" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-[22%] h-[60%] w-full opacity-60">
        <path d="M0 210 C260 140 420 260 720 210 S1180 120 1440 190 V330 C1180 270 980 360 720 330 S240 280 0 350 Z" fill="#b9fbe9" />
        <path d="M0 420 C300 360 520 470 800 420 S1250 360 1440 400 V470 C1200 430 1000 520 760 480 S260 430 0 490 Z" fill="#c4fdee" />
      </svg>

      <div className="relative mx-auto max-w-[1180px]">
        <h2 className="text-center text-[36px] font-black leading-[1.02] tracking-tight text-ink sm:text-[46px] lg:text-[clamp(44px,4.3vw,80px)]">{t.landing.voice.title}</h2>
        <p className="mt-2 text-center text-[18px] font-bold text-ink lg:text-[clamp(18px,2.1vw,38px)]">{t.landing.voice.sub}</p>

        <div ref={scene} className={`ld-scene mx-auto mt-7 max-w-[1080px] rounded-[34px] bg-cream p-2.5 shadow-[0_8px_0_#d9ecdf,0_24px_48px_rgb(20_110_90/0.18)] sm:p-4 lg:mt-[3.2vw] lg:rounded-[clamp(34px,3vw,52px)] ${shown ? "is-in" : ""}`}>
          <div ref={grid} className="relative grid gap-3 sm:gap-4 md:grid-cols-2">
            {CARDS.map((c, i) => {
              const p = progress[c.side];
              const on = playing === c.side;
              const label = c.side === "orig" ? t.common.original : t.common.twin;
              const alt = c.side === "orig" ? t.landing.voice.origAlt : t.landing.voice.twinAlt;
              return (
                <div key={c.side} ref={(el) => void (cards.current[c.side] = el)} className={`ld-rise relative overflow-hidden rounded-[26px] ${c.bg} lg:rounded-[clamp(26px,2.2vw,40px)]`} style={{ "--d": `${i * 0.12}s` } as CSSProperties}>
                  <img src={c.img} alt={alt} width={c.w} height={c.h} loading="lazy" decoding="async" className="block aspect-[598/354] w-full object-cover object-top" />
                  <span className="absolute left-[4%] top-[6%] rounded-full bg-cream px-4 py-1.5 text-[15px] font-extrabold text-ink shadow-[0_3px_0_rgb(0_0_0/0.08)] lg:px-[1.4vw] lg:text-[clamp(15px,1.35vw,24px)]">{label}</span>
                  <audio
                    ref={(el) => void (audio.current[c.side] = el)}
                    src={c.src}
                    preload="none"
                    onPlay={() => setPlaying(c.side)}
                    onPause={() => setPlaying((s) => (s === c.side ? null : s))}
                    onEnded={() => setProgress((q) => ({ ...q, [c.side]: 1 }))}
                  />
                  {/* Плеер: Play и волна с индикатором. */}
                  <div className="relative mx-2.5 -mt-[7%] mb-2.5 flex items-center gap-3 rounded-full bg-cream px-2.5 py-2 shadow-[0_4px_0_rgb(0_0_0/0.07)] sm:mx-4 sm:mb-4 lg:gap-[1.2vw] lg:px-[1vw] lg:py-[0.7vw]">
                    <button
                      onClick={() => toggle(c.side)}
                      aria-label={on ? t.landing.voice.pauseLabel(label.toLowerCase()) : t.landing.voice.listenLabel(label.toLowerCase())}
                      aria-pressed={on}
                      className="btn-primary grid size-[54px] shrink-0 place-items-center rounded-full !shadow-[0_4px_0_var(--color-orange-deep)] lg:size-[clamp(54px,4.6vw,84px)]"
                    >
                      <Icon name={on ? "pause" : "play"} className="size-7 lg:size-[2.3vw]" />
                    </button>
                    <div aria-hidden className="relative flex h-[44px] flex-1 items-center justify-between gap-[2px] lg:h-[clamp(44px,4vw,72px)]">
                      {PEAKS[c.side].map((h, k) => (
                        <span
                          key={k}
                          className={`w-[4px] rounded-full transition-opacity lg:w-[clamp(4px,0.36vw,7px)] ${c.wave} ${(k + 0.5) / PEAKS[c.side].length <= p ? "opacity-100" : "opacity-40"}`}
                          style={{ height: `${Math.max(10, h * 100)}%` }}
                        />
                      ))}
                      {p > 0 && p < 1 && <span className="absolute inset-y-[-6%] w-[3px] -translate-x-1/2 rounded-full bg-ink" style={{ left: `${p * 100}%` }} />}
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Оранжевая рамка активной карточки. */}
            <span aria-hidden ref={halo} className={`ld-halo pointer-events-none absolute left-0 top-0 rounded-[30px] border-[5px] border-orange shadow-[0_0_0_5px_rgb(255_138_31/0.25),0_10px_30px_rgb(255_106_10/0.35)] lg:rounded-[clamp(30px,2.5vw,44px)] ${shown || reduce ? "opacity-100" : "opacity-0"}`} />
          </div>
          <p lang="en" className="px-3 pb-2 pt-4 text-center text-[21px] font-black leading-tight text-ink sm:text-[26px] lg:pb-[0.6vw] lg:pt-[1.4vw] lg:text-[clamp(22px,2.3vw,40px)]">
            {PHRASES.wv.text}
          </p>
        </div>
        <p className="mx-auto mt-4 max-w-[640px] text-center text-[14px] font-bold text-ink-soft">
          {t.landing.voice.note}
        </p>
      </div>

      {/* Лиловая волна — переход к челленджу. */}
      <svg aria-hidden viewBox="0 0 1440 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[60px] w-full lg:h-[7vw]">
        <path d="M0 60 C300 20 520 30 760 64 S1200 110 1440 58 V120 H0 Z" fill="#e5d4fb" />
      </svg>
    </section>
  );
}
