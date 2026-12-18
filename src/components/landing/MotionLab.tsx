"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui";
import { useReveal } from "./motion";

type Tab = "rec" | "scan" | "coach";

const TABS: [Tab, string][] = [
  ["rec", "Запись"],
  ["scan", "Разбор"],
  ["coach", "Тренировка"],
];

// Подсказка в углу кадра есть всегда, меняется только текст.
const TIP: Record<Tab, [string, string]> = {
  rec: ["15 с", "Прочитай фразу вслух"],
  scan: ["/w/", "Округли губы"],
  coach: ["/w/", "Повтори за Oki"],
};

// Губы в кадре lab-cat.webp (788×583), проценты. Разбор — как сейчас, тренировка — округлённая цель.
const MOUTH = { x: 53.05, y: 69.3 };
const NOW = { rx: 7.6, ry: 7.9 };
const GOAL = { rx: 5.2, ry: 9.2 };
const DOTS = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);

// Узор волны внизу панели: тише по краям, громче в середине.
const BARS = Array.from({ length: 44 }, (_, i) => {
  const edge = Math.min(i, 43 - i);
  if (edge < 4) return 0.12;
  return 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55));
});

export function MotionLab() {
  const [panel, shown] = useReveal<HTMLDivElement>(0.4);
  const [tab, setTab] = useState<Tab>("scan");
  const [replay, setReplay] = useState(0);
  const [sec, setSec] = useState(0);

  // «Запись»: таймер идёт до 15 секунд и начинается заново.
  useEffect(() => {
    if (tab !== "rec" || !shown) return;
    const id = setInterval(() => setSec((s) => (s + 1) % 16), 1000);
    return () => clearInterval(id);
  }, [tab, shown]);

  const pick = (t: Tab) => {
    setTab(t);
    setSec(0);
    setReplay((r) => r + 1);
  };

  const shape = tab === "coach" ? GOAL : NOW;
  const time = tab === "rec" ? `00:${String(sec).padStart(2, "0")}` : tab === "scan" ? "00:07" : "00:03";

  return (
    <section id="how" className="relative scroll-mt-4 bg-[#fdf2e1] px-4 pb-28 pt-10 lg:pb-[11vw] lg:pt-[4vw]">
      <div className="mx-auto grid max-w-[1320px] items-center gap-8 lg:grid-cols-[57fr_43fr] lg:gap-[4vw]">
        {/* Текст и переключатели: на телефоне — над кадром. */}
        <div className="mx-auto w-full max-w-[440px] text-center sm:max-w-[560px] lg:order-2 lg:max-w-none lg:text-left">
          <h2 className="text-[42px] font-black leading-[0.98] tracking-tight text-ink sm:text-[54px] lg:text-[clamp(48px,5.3vw,96px)]">Увидь, что делают губы.</h2>
          <p className="mt-4 text-[18px] font-bold leading-snug text-ink-soft lg:mt-[1.6vw] lg:text-[clamp(18px,1.95vw,34px)]">
            Oki выделяет сложный звук и подсказывает, как его произнести.
          </p>
          <div role="tablist" aria-label="Что показать в кадре" className="mt-6 grid grid-cols-3 gap-1 rounded-full border-2 border-line bg-cream p-1.5 shadow-[0_5px_0_#e3d3bd] lg:mt-[2.6vw]">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                role="tab"
                id={`lab-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="lab-panel"
                onClick={() => pick(id)}
                className={`h-[48px] rounded-full text-[16px] font-extrabold transition-colors sm:text-[18px] lg:h-[clamp(48px,4.4vw,80px)] lg:text-[clamp(16px,1.75vw,30px)] ${
                  tab === id ? "btn-primary !shadow-[0_4px_0_var(--color-orange-deep)]" : "text-ink hover:bg-cream-2"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Кадр камеры с котом Oki. */}
        <div
          ref={panel}
          id="lab-panel"
          role="tabpanel"
          aria-labelledby={`lab-tab-${tab}`}
          className={`ld-scene mx-auto w-full max-w-[560px] rounded-[34px] bg-cream p-2.5 shadow-[0_8px_0_#e8d7c0,0_24px_48px_rgb(120_70_20/0.14)] sm:p-4 lg:order-1 lg:max-w-none lg:rounded-[clamp(34px,3.4vw,56px)] lg:p-[1.9vw] ${shown ? "is-in" : ""}`}
        >
          <div className="relative overflow-hidden rounded-[24px] border-[3px] border-ink/85 bg-[#62d4b4] [container-type:inline-size] lg:rounded-[clamp(24px,2.4vw,40px)]">
            <img src="/img/landing/lab-cat.webp" alt="Кот Oki в кадре камеры: Oki отмечает точки вокруг губ" width={788} height={583} loading="lazy" decoding="async" className="block aspect-[788/583] w-full" />

            {/* Уголки видоискателя. */}
            {(["left-[3%] top-[4%] border-l-[3px] border-t-[3px] rounded-tl-[3cqw]", "right-[3%] top-[4%] border-r-[3px] border-t-[3px] rounded-tr-[3cqw]", "bottom-[4%] left-[3%] border-b-[3px] border-l-[3px] rounded-bl-[3cqw]", "bottom-[4%] right-[3%] border-b-[3px] border-r-[3px] rounded-br-[3cqw]"] as const).map((c) => (
              <span key={c} aria-hidden className={`absolute size-[8cqw] border-white/90 ${c}`} />
            ))}

            {/* Таймер записи. */}
            <span className="absolute left-[4.4%] top-[8.6%] flex items-center gap-[1.2cqw] rounded-full bg-cream px-[2.4cqw] py-[1cqw] text-[max(12px,3.5cqw)] font-extrabold tabular-nums text-ink shadow-[0_3px_0_#dccbb5]">
              <span className={`size-[max(9px,2.6cqw)] rounded-full bg-[#f2554d] ${tab === "rec" ? "ld-rec-dot" : ""}`} />
              {time}
            </span>

            {/* Линия сканирования: проходит кадр и останавливается на губах. */}
            {tab !== "coach" && (
              <span key={`scan-${replay}`} aria-hidden className={`${tab === "scan" ? "ld-scan" : "top-[67.4%] opacity-80"} absolute inset-x-[20%] h-[1.1cqw] -translate-y-1/2 rounded-full bg-[linear-gradient(90deg,transparent,#b8ffd9_18%,#ffffff_50%,#b8ffd9_82%,transparent)] shadow-[0_0_2.4cqw_0.6cqw_rgb(120_255_170/0.55)]`} />
            )}

            {/* Цель для тренировки: округлённые губы. */}
            {tab === "coach" && (
              <span
                key={`goal-${replay}`}
                aria-hidden
                className="ld-spark absolute rounded-[50%] border-[0.5cqw] border-dashed border-orange"
                style={{ left: `${MOUTH.x - GOAL.rx}%`, top: `${MOUTH.y - GOAL.ry}%`, width: `${GOAL.rx * 2}%`, height: `${GOAL.ry * 2}%`, "--d": "0s" } as CSSProperties}
              />
            )}

            {/* Точки вокруг губ: загораются по очереди, на тренировке сходятся к цели, при записи — тусклее. */}
            {DOTS.map((a, i) => (
              <span
                key={i}
                aria-hidden
                className={`ld-dot-pos absolute size-[1.9cqw] -translate-x-1/2 -translate-y-1/2 ${tab === "rec" ? "opacity-60" : ""}`}
                style={{ left: `${MOUTH.x + shape.rx * Math.cos(a)}%`, top: `${MOUTH.y + shape.ry * Math.sin(a)}%` }}
              >
                <span key={replay} className="ld-dot block size-full rounded-full bg-white shadow-[0_0_1.4cqw_rgb(255_255_255/0.9)]" style={{ "--d": `${(tab === "scan" ? 1.35 : 0.1) + i * 0.05}s` } as CSSProperties} />
              </span>
            ))}

            {/* Подсказка: выезжает справа. */}
            <div
              key={`tip-${tab}-${replay}`}
              className="ld-tip absolute bottom-[4%] right-[2.5%] min-w-[38%] rounded-[3.4cqw] bg-cream px-[3cqw] py-[2.3cqw] text-center shadow-[0_0.8cqw_0_#dccbb5,0_2cqw_4cqw_rgb(40_60_40/0.18)]"
              style={{ "--d": tab === "scan" ? "2.05s" : "0.15s" } as CSSProperties}
            >
              <span aria-hidden className="absolute -left-[2.4cqw] top-[22%] size-[4cqw] rotate-45 rounded-[0.8cqw] bg-cream" />
              <p className="relative text-[max(20px,6.4cqw)] font-black leading-none text-ink" lang={tab === "rec" ? undefined : "en"}>
                {TIP[tab][0]}
              </p>
              <p className="relative mt-[0.8cqw] whitespace-nowrap text-[max(12px,3.4cqw)] font-extrabold text-ink">{TIP[tab][1]}</p>
            </div>
          </div>

          {/* Микрофон и волна записи. */}
          <div className="mt-2.5 flex items-center gap-4 px-1 sm:mt-4 lg:gap-[1.6vw]">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-full bg-cream-2 text-ink shadow-[0_4px_0_#dccbb5] lg:size-[clamp(52px,4.6vw,84px)]">
              <Icon name="mic" className="size-7 lg:size-[2.2vw]" />
            </span>
            <div aria-hidden className="flex h-[44px] flex-1 items-center justify-between gap-[2px] lg:h-[clamp(44px,4vw,72px)]">
              {BARS.map((h, i) => {
                const hot = tab === "scan" && i >= 9 && i <= 13;
                return (
                  <span
                    key={i}
                    className={`w-[3px] rounded-full lg:w-[clamp(3px,0.3vw,5px)] ${hot ? "bg-orange" : "bg-ink"} ${tab === "rec" && h > 0.15 ? "ld-bar-live" : ""}`}
                    style={{ height: `${Math.max(12, h * 100)}%`, animationDelay: `${(i % 7) * -0.13}s` }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Мятная волна — переход к сравнению голосов. */}
      <svg aria-hidden viewBox="0 0 1440 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[60px] w-full lg:h-[8vw]">
        <path d="M0 70 C240 120 420 118 720 86 S1200 20 1440 54 V120 H0 Z" fill="#96efdf" />
      </svg>
    </section>
  );
}
