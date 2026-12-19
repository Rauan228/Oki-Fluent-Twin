// Ключ localStorage с вызовами браузера (src/lib/client/challenges.ts) и скрипт роли для /c/[id].
// Отдельный модуль без "use client": скрипт встраивается в <head> корневого layout.

export const LOCAL_KEY = "oki.ch";

/**
 * Скрипт до отрисовки на /c/<id>: если это мой вызов или я его уже прошёл, прячем «Принять вызов» из серверного HTML
 * (html[data-ch-role] в globals.css), пока React не покажет нужный экран. Иначе автор на секунду видел бы чужую кнопку.
 * В <head>, а не в странице: скрипт внутри React-дерева ругается при клиентской навигации и там не нужен.
 */
export const CHALLENGE_ROLE_BOOT = `(function(){try{var m=/^\\/c\\/([^/?#]+)\\/?$/.exec(location.pathname);if(!m)return;
var s=JSON.parse(localStorage.getItem(${JSON.stringify(LOCAL_KEY)})||"{}"),i=m[1],r=s.own&&s.own[i]?"owner":s.played&&s.played[i]?"played":"";
if(r){var d=document.documentElement;d.setAttribute("data-ch-role",r);setTimeout(function(){d.removeAttribute("data-ch-role")},4000)}}catch(e){}})();`;
