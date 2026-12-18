"use client";

import { dict, type Lang } from "../i18n";
import { codeLabel, typeTitle } from "../speakingTypes";
import { track } from "./track";

/** «Поделиться типом»: системное меню или копия текста со ссылкой. */
export async function shareType(code: string, lang: Lang) {
  const text = dict(lang).share.typeText(typeTitle(code, lang), codeLabel(code));
  const url = window.location.origin;
  const canShare = typeof navigator.share === "function";
  track("type_shared", { code, channel: canShare ? "share" : "copy" });
  try {
    if (canShare) await navigator.share({ title: "Oki Fluent Twin", text, url });
    else await navigator.clipboard.writeText(`${text} ${url}`);
  } catch {
    /* закрыли меню */
  }
}
