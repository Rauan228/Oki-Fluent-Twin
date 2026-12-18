"use client";

import { createContext, createElement, Fragment, useContext, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_LANG, dict, isLang, LANG_KEY, langFromLocale, type Dict, type Lang } from "../i18n";

// Язык интерфейса в браузере. Начальное значение выбрал скрипт в <head> (LANG_BOOT) и записал в <html data-lang>.
// Отдельный стор, а не часть flow: смена языка не трогает запись, разбор и остальное состояние сессии.

let current: Lang | null = null;
const listeners = new Set<() => void>();

function resolve(): Lang {
  const boot = document.documentElement.dataset.lang;
  if (isLang(boot)) return boot;
  // Скрипт не отработал (например, в тестах) — та же логика без ?lang.
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* хранилище недоступно */
  }
  return langFromLocale(navigator.language);
}

export function getLang(): Lang {
  if (typeof window === "undefined") return DEFAULT_LANG;
  return (current ??= resolve());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Явный выбор: сохраняем в cookie (для сервера) и localStorage, обновляем <html lang>. */
export function setLang(lang: Lang) {
  if (lang === getLang()) return;
  current = lang;
  document.cookie = `${LANG_KEY}=${lang};path=/;max-age=31536000;samesite=lax`;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* хранилище недоступно */
  }
  const html = document.documentElement;
  html.lang = lang;
  html.dataset.lang = lang;
  html.removeAttribute("data-lang-gate");
  listeners.forEach((l) => l());
}

// Язык, на котором сервер отрендерил HTML. Статические страницы — ru, динамические (/c/[id]) передают свой.
const SsrLang = createContext<Lang>(DEFAULT_LANG);

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return createElement(SsrLang, { value: lang }, children);
}

export function useLang(): Lang {
  const ssr = useContext(SsrLang);
  return useSyncExternalStore(subscribe, getLang, () => ssr);
}

export function useT(): Dict {
  return dict(useLang());
}

/** Перевод с разметкой внутри: «Звук {sound} в слове {word}» → части строки и узлы на местах плейсхолдеров. */
export function rich(template: string, parts: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/).map((chunk, i) => {
    const key = /^\{(\w+)\}$/.exec(chunk)?.[1];
    return createElement(Fragment, { key: i }, key && key in parts ? parts[key] : chunk);
  });
}
