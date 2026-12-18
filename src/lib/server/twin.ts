import "server-only";
import type { TwinLang, TwinVoice, WordResult } from "../types";
import { env } from "./env";
import { saveMedia } from "./media";
import { alignWords, judgeTwins, transcribeWords, type AudioPart } from "./openai";
import { signVoiceRef } from "./token";
import { cloneSpeak, deleteTasks, uploadMedia } from "./wavespeed";

/**
 * Двойник на английском: образец → N вариантов клона параллельно → модель слушает их рядом
 * с оригиналом и выбирает тот, где произношение чище и голос узнаётся (этап 0).
 */
export async function renderTwin(sessionId: string, sample: Buffer, text: string): Promise<TwinVoice> {
  const refUrl = await uploadMedia(sample, "voice.wav", "audio/wav");
  const runs = await Promise.allSettled(Array.from({ length: env.twinCandidates }, () => cloneSpeak(refUrl, text, "en")));
  const ok = runs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  try {
    if (!ok.length) throw new Error(`twin: all candidates failed (${runs.map((r) => (r.status === "rejected" ? String(r.reason) : "")).join("; ")})`);

    let best = 0;
    let score: number | undefined;
    let similarity: number | undefined;
    let words: WordResult[] | undefined;
    if (env.openaiKey) {
      const original: AudioPart = { data: sample, mime: "audio/wav" };
      const [judged, timings] = await Promise.all([
        judgeTwins(original, ok, text).catch((e) => {
          console.warn("twin judge", e);
          return null;
        }),
        Promise.all(ok.map((c) => transcribeWords(c, text).catch(() => []))),
      ]);
      if (judged) {
        // Произношение важнее, но двойник обязан звучать как ты.
        const rank = (j: { pron: number; similarity: number }) => 0.55 * j.pron + 0.45 * j.similarity;
        best = judged.reduce((bi, j, i) => (rank(j) > rank(judged[bi]) ? i : bi), 0);
        score = judged[best].pron;
        similarity = judged[best].similarity;
      }
      const heard = timings[best];
      if (heard.length) {
        words = alignWords(text, heard, heard[heard.length - 1].end + 0.3).map((w) => ({ ...w, score: score ?? 0, phonemes: [] }));
      }
    }

    const chosen = ok[best];
    const ext = chosen.mime.includes("wav") ? "wav" : "mp3";
    const [audioUrl, sourceUrl] = await Promise.all([
      saveMedia(`${sessionId}/twin-en.${ext}`, chosen.data, chosen.mime),
      // Липсинку нужен публичный URL; результат задачи удаляем, поэтому кладём копию в загрузки.
      env.lipsync ? uploadMedia(chosen.data, `twin.${ext}`, chosen.mime) : Promise.resolve(undefined),
    ]);
    return { audioUrl, sourceUrl, words, score, similarity, ref: signVoiceRef(refUrl) };
  } finally {
    await deleteTasks(ok.map((c) => c.id));
  }
}

/** Та же фраза на другом языке или слово для тренировки — один вариант, без судьи. */
export async function renderTwinExtra(sessionId: string, refUrl: string, text: string, lang: TwinLang, name: string): Promise<TwinVoice> {
  const out = await cloneSpeak(refUrl, text, lang);
  try {
    const ext = out.mime.includes("wav") ? "wav" : "mp3";
    return { audioUrl: await saveMedia(`${sessionId}/${name}.${ext}`, out.data, out.mime) };
  } finally {
    await deleteTasks([out.id]);
  }
}
