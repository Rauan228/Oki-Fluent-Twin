import type { AccentDna } from "../types";
import { en } from "./en";
import { kk } from "./kk";
import { ru, type Dict } from "./ru";

// Языки интерфейса. Общий модуль для сервера и клиента: словари, проверка кода, язык по локали.

export type { Dict };

export const LANGS = ["ru", "en", "kk"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "ru";
/** Cookie и ключ localStorage с явным выбором языка (переключатель или ?lang=). */
export const LANG_KEY = "lang";
/** Подписи в переключателе: казахский — привычное KZ. */
export const LANG_LABEL: Record<Lang, string> = { ru: "RU", en: "EN", kk: "KZ" };

const DICTS: Record<Lang, Dict> = { ru, en, kk };

export function isLang(v: unknown): v is Lang {
  return typeof v === "string" && (LANGS as readonly string[]).includes(v);
}

export function dict(lang: Lang): Dict {
  return DICTS[lang] ?? ru;
}

/** Accent DNA на языке интерфейса: известные строки заглушки и примера переводим словарём, остальное — как есть. */
export function localizeDna(d: AccentDna, lang: Lang): AccentDna {
  const from = d.lang ?? DEFAULT_LANG;
  if (from === lang) return d;
  const src: Record<string, string> = dict(from).dna;
  const dst: Record<string, string> = dict(lang).dna;
  const tr = (v: string) => {
    const k = Object.keys(src).find((key) => src[key] === v);
    return k ? dst[k] : v;
  };
  return { ...d, regions: d.regions.map((r) => ({ ...r, name: tr(r.name) })), joke: tr(d.joke), lang };
}

/** Язык по локали: kk* → kk, ru/uk/be → ru, остальное → en; пусто → ru. */
export function langFromLocale(locale?: string | null): Lang {
  const l = (locale ?? "").trim().toLowerCase();
  if (!l) return DEFAULT_LANG;
  if (l.startsWith("kk")) return "kk";
  if (/^(ru|uk|be)\b/.test(l)) return "ru";
  return "en";
}

/** Первая локаль из Accept-Language — серверный аналог navigator.language. */
export function langFromAcceptLanguage(header?: string | null): Lang {
  return langFromLocale(header?.split(",")[0]?.split(";")[0]);
}

/**
 * Скрипт в <head> до отрисовки: выбирает язык, ставит <html lang> и «шлюз», который прячет статический HTML
 * на другом языке до гидратации (globals.css). Порядок — как в README: ?lang → cookie/localStorage → navigator → ru.
 * На /c/… ?lang= — только подсказка языка автора: сохранённый выбор друга важнее, и подсказка не сохраняется.
 */
export const LANG_BOOT = `(function(){try{
var L=${JSON.stringify(LANGS)},K=${JSON.stringify(LANG_KEY)},d=document.documentElement,ok=function(v){return L.indexOf(v)>=0};
var q=new URLSearchParams(location.search).get(K),hint=/^\\/c\\//.test(location.pathname);
var m=document.cookie.match(new RegExp("(?:^|; )"+K+"=([a-z]+)")),saved=m&&ok(m[1])?m[1]:null;
if(!saved){try{var s=localStorage.getItem(K);if(ok(s))saved=s}catch(e){}}
var l;
if(ok(q)&&!hint){l=q;saved=q}else if(saved){l=saved}else if(ok(q)){l=q}else{
var n=((navigator.languages&&navigator.languages[0])||navigator.language||"").toLowerCase();
l=!n?"ru":n.indexOf("kk")===0?"kk":/^(ru|uk|be)\\b/.test(n)?"ru":"en"}
if(saved){document.cookie=K+"="+saved+";path=/;max-age=31536000;samesite=lax";try{localStorage.setItem(K,saved)}catch(e){}}
d.lang=l;d.setAttribute("data-lang",l);d.setAttribute("data-lang-gate",l);
setTimeout(function(){d.removeAttribute("data-lang-gate")},4000);
}catch(e){}})();`;
