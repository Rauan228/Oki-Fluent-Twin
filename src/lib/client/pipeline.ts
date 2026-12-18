"use client";

import { buildFindings } from "../analysis";
import type { AccentDna, Assessment, Integrations, TwinLang, TwinVoice } from "../types";
import { SPEAKING_TYPE_ON } from "../speakingTypes";
import { getLang } from "./lang";
import { recomputeType } from "./speakingType";
import { flow } from "./store";

// Конвейер после записи: оценка → разбор губ → Accent DNA; параллельно голос двойника → видео-двойник.

const VIDEO_TIMEOUT_MS = 120_000;

// Фронт на Vercel, API на VPS: базовый адрес задаётся при сборке. Пусто — тот же origin.
export const apiUrl = (path: string) => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "") + path;

// Сервер недоступен на мгновение (перезапуск при деплое, ~1 с): nginx отвечает 502–504 без нашего JSON,
// или рвётся сеть. Такой запрос до приложения не дошёл — повторяем один раз. Ошибки приложения не повторяем.
async function post<T>(url: string, init: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(apiUrl(url), { method: "POST", ...init }).catch((e: unknown) => e as Error);
    const data = res instanceof Response ? await res.json().catch(() => null) : null;
    const unreachable = !(res instanceof Response) || (res.status >= 502 && res.status <= 504 && data === null);
    if (unreachable && attempt === 0) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    if (!(res instanceof Response)) throw res;
    if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
    return data as T;
  }
}

export const postForm = <T>(url: string, form: FormData) => post<T>(url, { body: form });
const postJson = <T>(url: string, body: unknown) =>
  post<T>(url, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function loadIntegrations() {
  if (flow.get().integrations) return;
  try {
    const res = await fetch(apiUrl("/api/status"));
    flow.set({ integrations: (await res.json()) as Integrations });
  } catch {
    /* статус нужен только для пометок «мок» */
  }
}

export function startProcessing() {
  const s = flow.get();
  if (!s.recording || !s.wav16 || s.assess.status === "pending") return;
  flow.set({ assess: { status: "pending" }, dna: { status: "idle" }, twin: { status: "pending" }, video: { status: "idle" } });
  void runAssess();
  void runTwin();
}

async function runAssess() {
  const s = flow.get();
  const form = new FormData();
  form.append("wav", s.wav16!, "rec.wav");
  form.append("phraseId", s.phraseId);
  form.append("duration", String(s.recording!.duration));
  try {
    const data = await postForm<Assessment>("/api/assess", form);
    const rec = flow.get().recording;
    const findings = buildFindings(data, rec?.frames ?? [], rec?.avOffset, getLang());
    flow.set({ assess: { status: "done", data }, findings });
    recomputeType();
    void runDna(data);
  } catch (e) {
    flow.set({ assess: { status: "error", error: e instanceof Error ? e.message : "error" } });
  }
}

async function runDna(a: Assessment) {
  // Пока пишется карточка на новом языке, старая остаётся на экране.
  const lang = getLang();
  flow.set((s) => ({ dna: { status: "pending", data: s.dna.data } }));
  const errors = a.words.flatMap((w) =>
    w.phonemes.filter((p) => p.score < 70).map((p) => ({ expected: p.ipa, heard: p.heard, word: w.text, score: Math.round(p.score) })),
  );
  try {
    const data = await postJson<AccentDna>("/api/accent-dna", { errors, overall: a.overall, lang });
    // Язык успели переключить ещё раз — этот ответ устарел, ждём следующий.
    if (getLang() === lang) flow.set({ dna: { status: "done", data: { ...data, lang } } });
  } catch (e) {
    if (getLang() === lang) flow.set((s) => ({ dna: s.dna.data ? { status: "done", data: s.dna.data } : { status: "error", error: e instanceof Error ? e.message : "error" } }));
  }
}

/** Смена языка: живую Accent DNA пишем заново на новом языке (меньше цента). Пример и мок переводятся словарём. */
export function relocalizeDna() {
  const s = flow.get();
  if (s.mode !== "live" || !s.assess.data || !s.dna.data || s.dna.data.mock) return;
  if ((s.dna.data.lang ?? "ru") === getLang()) return;
  void runDna(s.assess.data);
}

async function runTwin() {
  const s = flow.get();
  const form = new FormData();
  form.append("wav", s.wav24!, "sample.wav");
  form.append("phraseId", s.phraseId);
  form.append("sessionId", s.sessionId);
  form.append("consent", s.consent ? "1" : "0");
  // Видео грузим заранее и параллельно — только если липсинк включён.
  const upload = s.integrations?.lipsync ? uploadVideo() : Promise.resolve(null);
  try {
    const data = await postForm<TwinVoice & { mock?: boolean }>("/api/twin/voice", form);
    if (data.mock) {
      // Без ключа WaveSpeed «двойник» — исходная запись. Интерфейс помечает это как мок.
      const audioUrl = URL.createObjectURL(s.wav24!);
      flow.set({ twin: { status: "done", data: { audioUrl, mock: true }, mock: true }, video: { status: "skipped" } });
      return;
    }
    flow.set({ twin: { status: "done", data } });
    // Время ответа провайдера скачет 4–60 с, а первым чаще всего жмут ES: готовим его заранее (~0,5 ¢).
    void requestLang("es");
    const videoUrl = await upload;
    if (videoUrl && data.sourceUrl) void runLipsync(videoUrl, data.sourceUrl);
    else flow.set({ video: { status: "skipped" } });
  } catch (e) {
    flow.set({ twin: { status: "error", error: e instanceof Error ? e.message : "error" }, video: { status: "skipped" } });
  }
}

/** Видео записи — прямо в хранилище провайдера липсинка по выданному сервером слоту. */
async function uploadVideo(): Promise<string | null> {
  const s = flow.get();
  if (!s.recording?.blob) return null;
  flow.set({ video: { status: "uploading" } });
  try {
    const type = s.recording.mime.split(";")[0];
    const slot = await postJson<{ uploadUrl: string; uploadHeaders: Record<string, string>; downloadUrl: string }>("/api/upload", {
      size: s.recording.blob.size,
      type,
    });
    const put = await fetch(slot.uploadUrl, { method: "PUT", headers: slot.uploadHeaders, body: s.recording.blob });
    if (!put.ok) throw new Error(`upload ${put.status}`);
    return slot.downloadUrl;
  } catch (e) {
    console.warn("upload", e);
    return null;
  }
}

async function runLipsync(videoUrl: string, audioUrl: string) {
  const startedAt = Date.now();
  flow.set({ video: { status: "pending", startedAt } });
  try {
    const job = await postJson<{ jobId?: string; status?: string }>("/api/twin/video", { videoUrl, audioUrl });
    if (!job.jobId) {
      flow.set({ video: { status: "skipped" } });
      return;
    }
    while (Date.now() - startedAt < VIDEO_TIMEOUT_MS) {
      await new Promise((r) => setTimeout(r, 3000));
      const st = (await (await fetch(apiUrl(`/api/twin/video/${job.jobId}`))).json()) as { status: string; videoUrl?: string };
      if (st.status === "done" && st.videoUrl) {
        flow.set({ video: { status: "ready", url: st.videoUrl, startedAt } });
        return;
      }
      if (st.status === "failed") break;
    }
  } catch (e) {
    console.warn("lipsync", e);
  }
  // Таймаут или сбой: остаётся аудиоверсия (ТЗ T-6).
  flow.set({ video: { status: "failed", startedAt } });
}

export async function requestLang(lang: Exclude<TwinLang, "en">) {
  const s = flow.get();
  if (s.langs[lang]?.status === "pending" || s.langs[lang]?.status === "done") return;
  flow.set((st) => ({ langs: { ...st.langs, [lang]: { status: "pending" } } }));
  try {
    const data =
      s.mode === "demo"
        ? { mock: true, text: (await import("../phrases")).PHRASES[s.phraseId].translations[lang] }
        : await postJson<{ audioUrl?: string; text: string; mock?: boolean }>("/api/twin/lang", {
            sessionId: s.sessionId,
            phraseId: s.phraseId,
            lang,
            ref: s.twin.data?.ref,
          });
    const demoUrl = s.mode === "demo" && s.demoLangs?.includes(lang) ? demoAsset(`twin-${lang}.wav`) : undefined;
    flow.set((st) => ({
      langs: {
        ...st.langs,
        [lang]: { status: "done", data: { url: demoUrl ?? ("audioUrl" in data ? data.audioUrl : undefined), text: data.text, mock: !demoUrl && data.mock } },
      },
    }));
  } catch (e) {
    flow.set((st) => ({ langs: { ...st.langs, [lang]: { status: "error", error: String(e) } } }));
  }
}

export async function requestWord(word: string) {
  const s = flow.get();
  const key = word.toLowerCase();
  if (s.wordAudio[key]?.status === "pending" || s.wordAudio[key]?.status === "done") return;
  flow.set((st) => ({ wordAudio: { ...st.wordAudio, [key]: { status: "pending" } } }));
  try {
    const data =
      s.mode === "demo"
        ? { mock: false, audioUrl: demoAsset(`word-${key.replace(/[^a-z]/g, "")}.wav`) }
        : await postJson<{ audioUrl?: string; mock?: boolean }>("/api/twin/word", { sessionId: s.sessionId, word, ref: s.twin.data?.ref });
    flow.set((st) => ({ wordAudio: { ...st.wordAudio, [key]: { status: "done", data: { url: data.audioUrl, mock: data.mock } } } }));
  } catch (e) {
    flow.set((st) => ({ wordAudio: { ...st.wordAudio, [key]: { status: "error", error: String(e) } } }));
  }
}

export async function assessAttempt(wav: Blob, word: string, attempt: number): Promise<Assessment> {
  const form = new FormData();
  form.append("wav", wav, "attempt.wav");
  form.append("word", word);
  form.append("attempt", String(attempt));
  return postForm<Assessment>("/api/coach/attempt", form);
}

export async function createChallenge(name: string, preview?: string): Promise<string> {
  const s = flow.get();
  const main = s.findings[0];
  const { id } = await postJson<{ id: string }>("/api/challenge", {
    name,
    score: s.assess.data?.overall.pron ?? 0,
    phraseId: s.phraseId,
    hardPhoneme: main?.phoneme ?? "",
    accentDna: s.dna.data,
    preview,
    speakingType: SPEAKING_TYPE_ON ? s.speakingType?.code : undefined,
  });
  // ?lang= — подсказка языка автора; сохранённый выбор друга важнее (LANG_BOOT).
  return `${window.location.origin}/c/${id}?lang=${getLang()}`;
}

export const DEMO_BASE = "/demo/";
export function demoAsset(name: string) {
  return `${DEMO_BASE}${name}`;
}
