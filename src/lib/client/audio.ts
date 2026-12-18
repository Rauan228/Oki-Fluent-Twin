"use client";

// Проигрывание голоса двойника. Если файла нет (демо без сохранённого аудио или мок), читаем системным синтезом.

const LANG_TAGS: Record<string, string> = { en: "en-US", es: "es-ES", tr: "tr-TR", ru: "ru-RU" };

let current: HTMLAudioElement | null = null;

export function stopAudio() {
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

export function speak(text: string, lang = "en", rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === "undefined") return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANG_TAGS[lang] ?? lang;
    u.rate = rate;
    const voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith(u.lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}

/** Играет url; при ошибке загрузки — синтез речи fallbackText. Возвращает элемент для синхронизации с видео. */
export async function playClip(url: string | undefined, fallbackText: string, lang = "en", rate = 1): Promise<HTMLAudioElement | null> {
  stopAudio();
  if (url) {
    const a = new Audio(url);
    a.playbackRate = rate;
    current = a;
    try {
      await a.play();
      return a;
    } catch {
      current = null;
    }
  }
  void speak(fallbackText, lang, rate);
  return null;
}
