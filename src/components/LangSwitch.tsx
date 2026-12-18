"use client";

import { useRouter } from "next/navigation";
import { relocalizeDna } from "@/lib/client/pipeline";
import { recomputeType } from "@/lib/client/speakingType";
import { setLang, useLang, useT } from "@/lib/client/lang";
import { LANG_LABEL, LANGS, type Lang } from "@/lib/i18n";

// Переключатель «RU · EN · KZ» в шапке. Состояние сессии не сбрасывает: пересчитываем только тексты.
export function LangSwitch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const lang = useLang();
  const t = useT();
  const pick = (l: Lang) => {
    if (l === lang) return;
    setLang(l);
    // Улики Speaking Type и Accent DNA собраны строками — пересобираем на новом языке.
    recomputeType();
    relocalizeDna();
    // Серверные части (заголовок вкладки, метаданные) читают язык из cookie.
    router.refresh();
  };
  return (
    <div role="group" aria-label={t.common.language} className={`flex shrink-0 items-center rounded-full bg-cream-2 p-[3px] ${className}`}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => pick(l)}
          aria-pressed={lang === l}
          lang={l}
          className={`h-8 min-w-[34px] rounded-full px-1.5 text-[13px] font-black tracking-wide transition-colors ${lang === l ? "bg-orange text-white shadow-[0_2px_0_var(--color-orange-deep)]" : "text-ink-soft hover:text-ink"}`}
        >
          {LANG_LABEL[l]}
        </button>
      ))}
    </div>
  );
}
