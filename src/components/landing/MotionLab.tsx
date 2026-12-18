"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/ui";
import type { LipFrame, WordResult } from "@/lib/types";
import { useInView, useReducedMotion, useReveal } from "./motion";

type Tab = "rec" | "scan" | "coach";

const ORDER: Tab[] = ["rec", "scan", "coach"];
const TABS: Record<Tab, string> = { rec: "Запись", scan: "Разбор", coach: "Тренировка" };
const AUTO_MS = 4500;
const REC_MS = 7000;
// Близость к двойнику на тренировке: иллюстрация, от первой попытки к третьей.
const CLOSE_FROM = 58;
const CLOSE_TO = 81;

// Узор волны записи: тише по краям, громче в середине.
const BARS = Array.from({ length: 44 }, (_, i) => {
  const edge = Math.min(i, 43 - i);
  if (edge < 4) return 0.12;
  return 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55));
});

// «Запись»: ролик из scripts/make-lab-rec.py (петля 6,5 с, без звука) и тайминги слов из него же —
// губы кота и кота на экране телефона идут по ним.
const REC_LOOP = 6.5;
const REC_WORDS: [string, number, number][] = [
  ["Wow,", 0.369, 0.736], ["what", 0.793, 1.07], ["a", 1.137, 1.183], ["wonderful", 1.273, 1.837], ["view.", 1.904, 2.204],
  ["We", 3.562, 3.735], ["were", 3.79, 4.137], ["very", 4.564, 4.859], ["well.", 4.914, 5.255],
];
const REC_SECOND = 5; // первое слово второго предложения

// Демо-набор (тот же, что у «Посмотреть на примере»): контур губ по кадрам и слова с оценками.
// Грузим, только когда открыт «Разбор».
interface Demo {
  frames: { t: number; lips: number[] }[];
  words: (WordResult & { bad: boolean; heard?: string })[];
}
let demoReq: Promise<Demo | null> | null = null;
function loadDemo() {
  demoReq ??= fetch("/demo/manifest.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((m: { frames: LipFrame[]; assessment: { words: WordResult[] } } | null) => {
      if (!m) return null;
      return {
        frames: m.frames.filter((f) => f.lips?.length).map((f) => ({ t: f.t, lips: f.lips! })),
        words: m.assessment.words.map((w) => {
          const miss = w.phonemes.find((p) => p.ipa === "w" && p.score < 60);
          return { ...w, bad: !!miss, heard: miss?.heard };
        }),
      };
    })
    .catch(() => null);
  return demoReq;
}

function frameAt(frames: Demo["frames"], t: number) {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return frames[lo];
}

export function MotionLab() {
  const [panel, shown] = useReveal<HTMLDivElement>(0.4);
  const [section, inView] = useInView<HTMLElement>(0.35);
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<Tab>("rec");
  const [seen, setSeen] = useState<Record<Tab, boolean>>({ rec: true, scan: false, coach: false });
  const [touched, setTouched] = useState(false);
  const [round, setRound] = useState(0);

  const select = (t: Tab) => {
    setTab(t);
    setRound((r) => r + 1);
    setSeen((s) => (s[t] ? s : { ...s, [t]: true }));
  };

  // Пока блок на экране и вкладки не трогали — листаем сами. После первого нажатия — только вручную.
  // «Запись» держим, пока кот не договорит фразу (петля 6,5 с), остальные вкладки — AUTO_MS.
  useEffect(() => {
    if (!inView || touched || reduce || !shown) return;
    const id = setTimeout(() => {
      const next = ORDER[(ORDER.indexOf(tab) + 1) % ORDER.length];
      setTab(next);
      setRound((r) => r + 1);
      setSeen((s) => (s[next] ? s : { ...s, [next]: true }));
    }, tab === ORDER[0] ? REC_MS : AUTO_MS);
    return () => clearTimeout(id);
  }, [inView, touched, reduce, shown, tab, round]);

  // «Запись»: ролик грузится, когда блок рядом, и играет, только пока вкладка открыта; время ведёт таймер и субтитры.
  const recVideo = useRef<HTMLVideoElement>(null);
  const [recT, setRecT] = useState(0);
  const recReady = shown || inView;
  const recOn = tab === "rec" && inView && !reduce && recReady;
  useEffect(() => {
    const v = recVideo.current;
    if (!v) return;
    if (!recOn) {
      v.pause();
      return;
    }
    v.currentTime = 0;
    void v.play().catch(() => {});
    let raf = 0;
    let last = -1;
    const tick = () => {
      if (Math.abs(v.currentTime - last) > 0.04) {
        last = v.currentTime;
        setRecT(v.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [recOn, round]);
  const recTalking = !reduce && REC_WORDS.some(([, a, b]) => recT >= a - 0.05 && recT <= b + 0.05);

  // «Разбор»: время ролика ведёт контур губ, слова и подсказку.
  const scanVideo = useRef<HTMLVideoElement>(null);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!seen.scan) return;
    let live = true;
    void loadDemo().then((d) => live && setDemo(d));
    return () => {
      live = false;
    };
  }, [seen.scan]);
  useEffect(() => {
    if (tab !== "scan" || reduce) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const v = scanVideo.current;
      // ~20 кадров в секунду достаточно для контура и подсветки слов
      if (v && Math.abs(v.currentTime - last) > 0.05) {
        last = v.currentTime;
        setT(v.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tab, reduce]);

  const words = demo?.words ?? [];
  const now = words.find((w) => t >= w.start && t <= w.end + 0.15);
  const miss = words.find((w) => w.bad);
  const hint = reduce || !!now?.bad;

  return (
    <section ref={section} id="how" className="relative scroll-mt-4 bg-[#fdf2e1] px-4 pb-28 pt-10 lg:pb-[11vw] lg:pt-[4vw]">
      <div className="mx-auto grid max-w-[1320px] items-center gap-7 lg:grid-cols-[57fr_43fr] lg:gap-[4vw]">
        {/* Сцена: три момента одной истории. На телефоне — над текстом. */}
        <div
          ref={panel}
          id="lab-panel"
          role="tabpanel"
          aria-labelledby={`lab-tab-${tab}`}
          className={`ld-scene mx-auto w-full max-w-[560px] rounded-[34px] bg-cream p-2.5 shadow-[0_8px_0_#e8d7c0,0_24px_48px_rgb(120_70_20/0.14)] sm:p-4 lg:max-w-none lg:rounded-[clamp(34px,3.4vw,56px)] lg:p-[1.9vw] ${shown ? "is-in" : ""}`}
        >
          <div className="relative aspect-[4/3] overflow-hidden rounded-[24px] border-[3px] border-ink/85 bg-[#53dab3] [container-type:inline-size] lg:rounded-[clamp(24px,2.4vw,40px)]">
            {/* 1. Запись: Oki снимает себя на телефон. */}
            <Layer on={tab === "rec"}>
              {reduce || !recReady ? (
                <img src="/img/landing/lab-rec-poster.webp" alt="Кот Oki держит телефон на вытянутой лапе и снимает себя" width={960} height={720} loading="lazy" decoding="async" className="size-full object-cover" />
              ) : (
                <video ref={recVideo} src="/img/landing/lab-rec.mp4" poster="/img/landing/lab-rec-poster.webp" aria-label="Кот Oki снимает себя на телефон и говорит фразу" muted loop playsInline preload="auto" className="size-full object-cover" />
              )}
              <span className="absolute left-[75.5%] top-[26.4%] flex -rotate-[4deg] items-center gap-[0.7cqw] rounded-full bg-ink/75 px-[1.2cqw] py-[0.4cqw] text-[max(9px,1.9cqw)] font-extrabold tabular-nums text-white">
                <span className="ld-rec-dot size-[max(6px,1.3cqw)] rounded-full bg-[#ff4d4d]" />
                REC <span>00:{String(reduce ? 6 : Math.min(6, Math.floor(recT))).padStart(2, "0")}</span>
              </span>
              <RecWords t={reduce ? REC_LOOP : recT} all={reduce} />
            </Layer>

            {/* 2. Разбор: тот же Oki в ролике, поверх — контур губ и подсказка. */}
            <Layer on={tab === "scan"}>
              <Phone className="left-[12%] top-[5%] h-[90%] w-[37%]">
                {seen.scan && (
                  <>
                    <PhoneVideo ref={scanVideo} src="/demo/original.mp4" active={tab === "scan"} reduce={reduce} label="Ролик: кот Oki читает фразу" />
                    <LipsOverlay video={scanVideo} demo={demo} t={reduce ? 0.1 : t} bad={!!now?.bad} />
                    {!reduce && tab === "scan" && <span key={round} aria-hidden className="ld-phone-scan absolute inset-x-0 h-[1.2cqw] bg-[linear-gradient(90deg,transparent,#b8ffd9_20%,#fff_50%,#b8ffd9_80%,transparent)] shadow-[0_0_2cqw_0.5cqw_rgb(120_255_170/0.55)]" />}
                  </>
                )}
              </Phone>
              <div className={`absolute left-[54%] top-[22%] w-[38%] origin-bottom-left rounded-[3cqw] bg-cream px-[2.6cqw] py-[2cqw] text-center shadow-[0_0.8cqw_0_#dccbb5,0_2cqw_4cqw_rgb(40_60_40/0.18)] transition-[opacity,transform] duration-300 ${hint ? "scale-100 opacity-100" : "scale-90 opacity-0"}`}>
                <span aria-hidden className="absolute -left-[1.6cqw] top-[42%] size-[3.4cqw] rotate-45 rounded-[0.6cqw] bg-cream" />
                <p className="relative text-[max(20px,6cqw)] font-black leading-none text-bad" lang="en">/w/</p>
                <p className="relative mt-[0.8cqw] text-[max(12px,3.2cqw)] font-extrabold text-ink">Округли губы</p>
                {miss?.heard && <p className="relative mt-[0.6cqw] text-[max(10px,2.3cqw)] font-bold text-ink-soft">слышно /{miss.heard}/</p>}
              </div>
            </Layer>

            {/* 3. Тренировка: двойник на экране, Oki повторяет с округлёнными губами. */}
            <Layer on={tab === "coach"}>
              <img src="/img/landing/lab-coach.webp" alt="Кот Oki округляет губы и повторяет за двойником" width={540} height={720} loading="lazy" decoding="async" className="absolute bottom-0 left-[2%] h-full w-auto [mask-image:linear-gradient(90deg,#000_82%,transparent)]" />
              <span className={`absolute left-[30%] top-[5%] rounded-[2.6cqw] bg-cream px-[2.4cqw] py-[1.2cqw] text-[max(13px,3.4cqw)] font-black text-ink shadow-[0_0.6cqw_0_#dccbb5] ${tab === "coach" ? "ld-say" : ""}`} key={tab === "coach" ? round : -1}>
                <span aria-hidden className="absolute -bottom-[1cqw] left-[18%] size-[2.6cqw] rotate-45 bg-cream" />
                <span className="relative">Ещё раз!</span>
              </span>
              <Phone className="left-[60%] top-[5%] h-[90%] w-[35%]">
                {seen.coach && <PhoneVideo src="/demo/twin.mp4" active={tab === "coach"} reduce={reduce} label="Ролик: двойник Oki произносит фразу" />}
                <span className="absolute left-[6%] top-[5%] rounded-full bg-cream/90 px-[1.4cqw] py-[0.3cqw] text-[max(9px,1.9cqw)] font-extrabold text-ink">Двойник</span>
              </Phone>
            </Layer>
          </div>

          {/* Низ панели: волна записи, слова разбора или близость к двойнику. */}
          <div className="mt-2.5 flex min-h-[64px] items-center gap-4 px-1 sm:mt-4 lg:min-h-[clamp(64px,5vw,92px)] lg:gap-[1.6vw]">
            {tab === "rec" && (
              <>
                <span className="grid size-[52px] shrink-0 place-items-center rounded-full bg-cream-2 text-ink shadow-[0_4px_0_#dccbb5] lg:size-[clamp(52px,4.6vw,84px)]">
                  <Icon name="mic" className="size-7 lg:size-[2.2vw]" />
                </span>
                <div aria-hidden className="flex h-[44px] flex-1 items-center justify-between gap-[2px] lg:h-[clamp(44px,4vw,72px)]">
                  {/* Волна живёт, пока кот говорит, и затихает в паузах. */}
                  {BARS.map((h, i) => (
                    <span
                      key={i}
                      className={`w-[3px] rounded-full bg-ink transition-transform duration-150 lg:w-[clamp(3px,0.3vw,5px)] ${h > 0.15 && (recTalking || reduce) ? "ld-bar-live" : ""}`}
                      style={{ height: `${Math.max(12, h * 100)}%`, animationDelay: `${(i % 7) * -0.13}s`, transform: recTalking || reduce || h <= 0.15 ? undefined : "scaleY(0.3)" }}
                    />
                  ))}
                </div>
              </>
            )}
            {tab === "scan" && (
              <p lang="en" className="flex flex-1 flex-wrap justify-center gap-x-1.5 gap-y-1 text-[17px] font-black leading-tight lg:text-[clamp(17px,1.6vw,28px)]">
                {words.length === 0 && <span className="text-ink-soft">Wow, what a wonderful view…</span>}
                {words.map((w) => {
                  const cur = now === w;
                  return (
                    <span
                      key={w.start}
                      className={`rounded-[10px] px-1.5 py-0.5 transition-colors duration-150 ${cur ? (w.bad ? "bg-bad text-white" : "bg-orange text-white") : w.bad && (reduce || t > w.start) ? "text-bad underline decoration-[3px] underline-offset-4" : "text-ink"}`}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </p>
            )}
            {tab === "coach" && <CoachBar key={round} reduce={reduce} />}
          </div>
        </div>

        {/* Текст и переключатели. */}
        <div className="mx-auto w-full max-w-[440px] text-center sm:max-w-[560px] lg:max-w-none lg:text-left">
          <h2 className="text-[42px] font-black leading-[0.98] tracking-tight text-ink sm:text-[54px] lg:text-[clamp(48px,5.3vw,96px)]">Увидь, что делают губы.</h2>
          <p className="mt-4 text-[18px] font-bold leading-snug text-ink-soft lg:mt-[1.6vw] lg:text-[clamp(18px,1.95vw,34px)]">
            Oki выделяет сложный звук и подсказывает, как его произнести.
          </p>
          <div role="tablist" aria-label="Что показать в кадре" className="mt-6 grid grid-cols-3 gap-1 rounded-full border-2 border-line bg-cream p-1.5 shadow-[0_5px_0_#e3d3bd] lg:mt-[2.6vw]">
            {ORDER.map((id) => (
              <button
                key={id}
                role="tab"
                id={`lab-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="lab-panel"
                onClick={() => {
                  setTouched(true);
                  select(id);
                }}
                className={`h-[48px] rounded-full text-[16px] font-extrabold transition-colors sm:text-[18px] lg:h-[clamp(48px,4.4vw,80px)] lg:text-[clamp(16px,1.75vw,30px)] ${
                  tab === id ? "btn-primary !shadow-[0_4px_0_var(--color-orange-deep)]" : "text-ink hover:bg-cream-2"
                }`}
              >
                {TABS[id]}
              </button>
            ))}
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

/** Слой сцены: плавно сменяет соседние. */
function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div aria-hidden={!on} className={`absolute inset-0 transition-opacity duration-500 ${on ? "opacity-100" : "pointer-events-none opacity-0"}`}>
      {children}
    </div>
  );
}

/** Телефон, нарисованный в CSS. */
function Phone({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={`absolute rounded-[3.6cqw] bg-ink p-[0.9cqw] shadow-[0_1.2cqw_0_rgb(74_37_17/0.35),0_3cqw_5cqw_rgb(20_70_60/0.3)] ${className}`}>
      <div className="relative size-full overflow-hidden rounded-[2.8cqw] bg-[#6fe0cd]">
        {children}
        <span aria-hidden className="absolute left-1/2 top-[1.6%] h-[2.4%] w-[28%] -translate-x-1/2 rounded-full bg-ink" />
      </div>
    </div>
  );
}

/** Ролик в телефоне: грузится, только когда вкладку открыли; без звука, по кругу. Под reduced motion — первый кадр. */
function PhoneVideo({ src, active, reduce, label, ref }: { src: string; active: boolean; reduce: boolean; label: string; ref?: RefObject<HTMLVideoElement | null> }) {
  const own = useRef<HTMLVideoElement>(null);
  const v = ref ?? own;
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    if (active && !reduce) void el.play().catch(() => {});
    else el.pause();
  }, [active, reduce, v]);
  return <video ref={v} src={reduce ? `${src}#t=0.1` : src} aria-label={label} muted loop playsInline preload={reduce ? "metadata" : "auto"} className="size-full object-cover" />;
}

/** Контур губ из демо-набора поверх ролика, в координатах кадра (как object-cover). */
function LipsOverlay({ video, demo, t, bad }: { video: RefObject<HTMLVideoElement | null>; demo: Demo | null; t: number; bad: boolean }) {
  const [size, setSize] = useState({ w: 600, h: 720 });
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const read = () => el.videoWidth && setSize({ w: el.videoWidth, h: el.videoHeight });
    read();
    el.addEventListener("loadedmetadata", read);
    return () => el.removeEventListener("loadedmetadata", read);
  }, [video]);
  if (!demo?.frames.length) return null;
  const lips = frameAt(demo.frames, t).lips;
  const outer = Array.from({ length: 20 }, (_, i) => [lips[i * 2] * size.w, lips[i * 2 + 1] * size.h]);
  const color = bad ? "#ff5a4a" : "#ffffff";
  const xs = outer.map((p) => p[0]);
  const ys = outer.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const u = size.w / 100;
  return (
    <svg aria-hidden viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 size-full">
      {/* Рамка фокуса вокруг губ — чтобы контур читался и на маленьком экране. */}
      <ellipse cx={cx} cy={cy} rx={(Math.max(...xs) - Math.min(...xs)) / 2 + 7 * u} ry={(Math.max(...ys) - Math.min(...ys)) / 2 + 6 * u} fill="none" stroke={color} strokeWidth={0.9 * u} strokeDasharray={`${2.4 * u} ${1.8 * u}`} strokeOpacity="0.9" />
      <polygon points={outer.map((p) => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth={0.9 * u} strokeLinejoin="round" />
      {outer.map(([x, y], i) => (i % 2 === 0 ? <circle key={i} cx={x} cy={y} r={1.3 * u} fill={color} stroke="#4a2511" strokeOpacity="0.35" strokeWidth={0.3 * u} /> : null))}
    </svg>
  );
}

/** Субтитры «Записи»: слова текущего предложения появляются по одному, звучащее — оранжевым. Под reduced motion — вся фраза. */
function RecWords({ t, all }: { t: number; all: boolean }) {
  const second = !all && t >= REC_WORDS[REC_SECOND][1] - 0.05; // первое предложение висит до начала второго
  const list = all ? REC_WORDS : second ? REC_WORDS.slice(REC_SECOND) : REC_WORDS.slice(0, REC_SECOND);
  // Звучит одно слово — последнее начавшееся, пока не кончилось.
  const last = list.findLastIndex(([, a]) => t >= a - 0.05);
  const live = !all && last >= 0 && t <= list[last][2] + 0.12 ? last : -1;
  return (
    <p lang="en" className={`absolute inset-x-[6%] bottom-[4.5%] flex flex-wrap justify-center gap-x-[1.2cqw] rounded-[2.6cqw] bg-cream/95 px-[2.4cqw] py-[1.1cqw] text-[max(13px,3.4cqw)] font-black leading-tight text-ink shadow-[0_0.6cqw_0_#dccbb5] transition-opacity duration-200 ${all || last >= 0 ? "opacity-100" : "opacity-0"}`}>
      {list.map(([w, a], i) => {
        const said = all || t >= a - 0.05;
        const cur = i === live;
        return (
          <span key={a} className={`transition-[opacity,transform,color] duration-200 ${said ? "translate-y-0 opacity-100" : "translate-y-[0.6cqw] opacity-0"} ${cur ? "text-orange" : ""}`}>
            {w}{" "}
          </span>
        );
      })}
    </p>
  );
}

/** Близость к двойнику растёт от первой попытки к третьей. */
function CoachBar({ reduce }: { reduce: boolean }) {
  const [v, setV] = useState(reduce ? CLOSE_TO : CLOSE_FROM);
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setV((x) => (x >= CLOSE_TO ? x : x + 1)), 1400 / (CLOSE_TO - CLOSE_FROM));
    return () => clearInterval(id);
  }, [reduce]);
  return (
    <div className="flex-1">
      <div className="flex items-baseline justify-between text-[15px] font-extrabold text-ink lg:text-[clamp(15px,1.35vw,24px)]">
        <span>Близость к двойнику</span>
        <span className="tabular-nums text-good">{v}%</span>
      </div>
      <div className="mt-1.5 h-[14px] overflow-hidden rounded-full bg-cream-2 shadow-[inset_0_2px_0_rgb(0_0_0/0.06)] lg:h-[clamp(14px,1.2vw,22px)]">
        <div className="h-full rounded-full bg-[linear-gradient(90deg,#ffb347,#2f9e44)]" style={{ width: `${v}%` } as CSSProperties} />
      </div>
    </div>
  );
}
