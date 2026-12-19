"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { LangSwitch } from "@/components/LangSwitch";
import { highlightWord, PHRASES } from "@/lib/phrases";
import type { PhraseId } from "@/lib/types";
import { useLang, useT } from "@/lib/client/lang";
import { ru } from "@/lib/i18n/ru";
import { useFlow } from "@/lib/client/store";

export function Screen({
  title,
  subtitle,
  back,
  badge,
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  back?: string | (() => void);
  badge?: ReactNode;
  children: ReactNode;
}) {
  const lang = useLang();
  return (
    <div className="relative min-h-dvh overflow-x-hidden">
      {/* Декор: облака и трава из макетов, поверх неба и под контентом. */}
      <img src="/img/cloud.webp" alt="" aria-hidden className="floaty pointer-events-none absolute -left-4 top-[16%] w-20 opacity-95" />
      <img src="/img/cloud.webp" alt="" aria-hidden className="floaty pointer-events-none absolute -right-6 top-[21%] w-16 -scale-x-100 opacity-90 [animation-delay:1.2s]" />
      <img src="/img/grass.webp" alt="" aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[88px] w-full object-cover object-top" />
      <main data-ui-lang={lang} className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))]">
        <Header back={back} />
        {badge && <div className="mt-3 flex justify-center">{badge}</div>}
        {title && <h1 className="title-shadow mt-4 whitespace-pre-line text-center text-[34px] font-black leading-[1.08] text-white">{title}</h1>}
        {subtitle && <p className="mt-1 text-center text-[17px] font-bold text-white/95">{subtitle}</p>}
        <div className="mt-5 flex flex-1 flex-col gap-4">{children}</div>
      </main>
    </div>
  );
}

// Шапка: «назад» · логотип · переключатель языка. На 390 px логотип ужимается раньше переключателя.
function Header({ back }: { back?: string | (() => void) }) {
  const router = useRouter();
  const t = useT();
  const onBack = () => {
    if (typeof back === "function") back();
    else if (back) router.push(back);
  };
  return (
    <div className="card relative flex h-[56px] items-center gap-1 rounded-full px-2 !shadow-[0_5px_0_#dccbb5,0_10px_24px_rgb(20_80_140/0.2)]">
      {back ? (
        <button onClick={onBack} aria-label={t.common.back} className="grid size-10 shrink-0 place-items-center rounded-full text-ink active:bg-cream-2">
          <Icon name="back" className="size-6" />
        </button>
      ) : (
        <span className="w-2 shrink-0" />
      )}
      <Link href="/" className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap text-[20px] font-extrabold min-[400px]:text-[22px]">
        <span className="text-orange">Oki</span>
        <span className="h-6 w-[2px] shrink-0 rounded bg-line" />
        <span className="truncate text-ink">Fluent Twin</span>
      </Link>
      <LangSwitch />
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "soft"; size?: "lg" | "md"; icon?: ReactNode };

export function Btn({ variant = "primary", size = "lg", icon, className = "", children, ...rest }: BtnProps) {
  const sizing = size === "lg" ? "h-[64px] text-[22px]" : "h-[52px] text-[18px]";
  return (
    <button
      {...rest}
      className={`${variant === "primary" ? "btn-primary" : "btn-soft"} ${sizing} flex w-full items-center justify-center gap-3 rounded-full px-6 font-extrabold ${className}`}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function LinkBtn({ href, variant = "soft", size = "md", icon, children, className = "" }: { href: string; variant?: "primary" | "soft"; size?: "lg" | "md"; icon?: ReactNode; children: ReactNode; className?: string }) {
  const sizing = size === "lg" ? "h-[64px] text-[22px]" : "h-[52px] text-[18px]";
  return (
    <Link href={href} className={`${variant === "primary" ? "btn-primary" : "btn-soft"} ${sizing} flex w-full items-center justify-center gap-3 rounded-full px-6 font-extrabold ${className}`}>
      {icon}
      <span className="truncate">{children}</span>
    </Link>
  );
}

export function Card({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div {...rest} className={`card ${className}`}>
      {children}
    </div>
  );
}

export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full bg-cream px-4 py-1.5 text-[15px] font-extrabold text-ink shadow-[0_3px_0_#dccbb5] ${className}`}>{children}</span>;
}

/** Метка временной заглушки: нужна по CLAUDE.md, чтобы мок не выдавался за настоящий результат. */
export function MockBadge({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-orange-deep/50 bg-butter/90 px-2.5 py-0.5 text-[12px] font-bold text-orange-deep">
      {t.common.mock} · {children}
    </span>
  );
}

export function PhraseCard({ phraseId }: { phraseId: PhraseId }) {
  const text = PHRASES[phraseId].text;
  const hl = highlightWord(phraseId);
  const i = text.indexOf(hl);
  return (
    <Card className="px-5 py-4 text-[22px] font-extrabold leading-snug" >
      <p lang="en">
        {text.slice(0, i)}
        <span className="text-orange">{hl}</span>
        {text.slice(i + hl.length)}
      </p>
    </Card>
  );
}

export function Spinner({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} animate-spin`} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

const PATHS: Record<string, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7M8 12h12" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" />
    </>
  ),
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" stroke="none" />,
  redo: <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="6" r="2.6" />
      <circle cx="18" cy="18" r="2.6" />
      <path d="M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6" />
    </>
  ),
  upload: <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />,
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  speaker: <path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />,
  headphones: <path d="M4 15v-3a8 8 0 0 1 16 0v3M4 15a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zM20 15a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
    </>
  ),
};

export function Icon({ name, className = "size-6" }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}

export function CircleCheck({ state }: { state: "done" | "active" | "todo" }) {
  if (state === "done")
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-good text-white">
        <Icon name="check" className="size-6" />
      </span>
    );
  if (state === "active") return <Spinner className="size-10 shrink-0 text-orange" />;
  return <span className="size-10 shrink-0 rounded-full border-[5px] border-line" />;
}

export function DemoBadge() {
  const note = useFlow((s) => s.demoNote);
  const t = useT();
  // Пометка из манифеста — запасной вариант: известный русский текст заменяем переводом, свой набор показываем как есть.
  const title = note === ru.common.demoSynthetic ? t.common.demoSynthetic : note;
  return (
    <span className="flex flex-col items-center gap-1">
      <Pill>{t.common.demoNoCamera}</Pill>
      {note && <span title={title}><MockBadge>{t.common.demoNote}</MockBadge></span>}
    </span>
  );
}
