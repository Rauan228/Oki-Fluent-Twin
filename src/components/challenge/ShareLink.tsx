"use client";

import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui";
import { useT } from "@/lib/client/lang";
import { track } from "@/lib/client/track";

const noop = () => () => undefined;

/** Ссылка-вызов и кнопки: системное меню (если есть), Telegram, WhatsApp, копировать. */
export function ShareLink({ url, text }: { url: string; text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  // Web Share есть не везде (десктопный Firefox, часть Android-браузеров) — кнопку показываем только там, где он есть.
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Старый браузер или http: выделяем текст для ручного копирования.
      const el = document.getElementById("ch-link") as HTMLInputElement | null;
      el?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
    track("challenge_link_shared", { via: "copy" });
    setTimeout(() => setCopied(false), 2000);
  };
  const share = async () => {
    try {
      await navigator.share({ title: "Oki Fluent Twin", text, url });
      track("challenge_link_shared", { via: "web-share" });
    } catch {
      /* закрыли меню */
    }
  };
  const tg = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  const chip = "flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full text-[15px] font-extrabold";

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="share-link">
      <div className="flex items-center gap-2 rounded-2xl bg-cream-2 py-1.5 pl-3 pr-1.5">
        <input
          id="ch-link"
          readOnly
          value={url.replace(/^https?:\/\//, "")}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="URL"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-bold outline-none"
          data-testid="challenge-url"
        />
        <button onClick={copy} className="btn-soft flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[15px] font-extrabold">
          <Icon name={copied ? "check" : "copy"} className="size-5" /> {copied ? t.challenge.copied : t.challenge.copy}
        </button>
      </div>
      <div className="flex gap-2">
        {canShare && (
          <button onClick={share} className={`btn-primary ${chip}`}>
            <Icon name="share" className="size-5" /> {t.challenge.send}
          </button>
        )}
        <a href={tg} target="_blank" rel="noreferrer" onClick={() => track("challenge_link_shared", { via: "telegram" })} className={`btn-soft ${chip} !text-[#16719f]`}>
          Telegram
        </a>
        <a href={wa} target="_blank" rel="noreferrer" onClick={() => track("challenge_link_shared", { via: "whatsapp" })} className={`btn-soft ${chip} !text-[#0f7a3f]`}>
          WhatsApp
        </a>
      </div>
    </div>
  );
}
