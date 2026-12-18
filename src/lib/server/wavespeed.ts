import "server-only";
import type { TwinLang } from "../types";
import { env } from "./env";

// WaveSpeed: клон голоса по короткому образцу (Qwen3 TTS / OmniVoice) и липсинк (LatentSync).
// Задача отправляется в очередь и опрашивается; результаты скачиваем и сразу удаляем у провайдера.

const API = "https://api.wavespeed.ai/api/v3";
const TERMINAL_FAIL = ["failed", "cancelled", "timeout", "deleted"];

function headers() {
  return { Authorization: `Bearer ${env.wavespeedKey}`, "Content-Type": "application/json" };
}

interface UploadSlot {
  uploadUrl: string;
  uploadHeaders: Record<string, string>;
  downloadUrl: string;
}

/** Слот прямой загрузки: браузер кладёт видео в хранилище WaveSpeed сам, минуя лимит тела функции. */
export async function createUploadSlot(filename: string, size: number, contentType: string): Promise<UploadSlot> {
  const res = await fetch(`${API}/media/uploads`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ filename, size, content_type: contentType }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    data?: { download_url: string; upload: { url: string; headers?: Record<string, string> } };
  };
  if (!res.ok || !data.data) throw new Error(`wavespeed upload slot ${res.status}`);
  return { uploadUrl: data.data.upload.url, uploadHeaders: data.data.upload.headers ?? {}, downloadUrl: data.data.download_url };
}

export async function uploadMedia(buf: Buffer, filename: string, contentType: string): Promise<string> {
  const slot = await createUploadSlot(filename, buf.length, contentType);
  const put = await fetch(slot.uploadUrl, {
    method: "PUT",
    headers: slot.uploadHeaders,
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(30_000),
  });
  if (!put.ok) throw new Error(`wavespeed put ${put.status}`);
  return slot.downloadUrl;
}

export async function submit(model: string, body: object): Promise<string> {
  const res = await fetch(`${API}/${model}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as { data?: { id?: string }; message?: string };
  if (!res.ok || !data.data?.id) throw new Error(`wavespeed ${model} ${res.status}: ${data.message ?? ""}`);
  return data.data.id;
}

export type TaskState = { status: "running" } | { status: "done"; output: string } | { status: "failed"; error?: string };

export async function taskState(id: string): Promise<TaskState> {
  const res = await fetch(`${API}/predictions/${id}/result`, { headers: headers(), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return { status: "failed", error: `HTTP ${res.status}` };
  const { data } = (await res.json()) as { data?: { status: string; outputs?: string[]; error?: string } };
  if (data?.status === "completed" && data.outputs?.[0]) return { status: "done", output: data.outputs[0] };
  if (!data || TERMINAL_FAIL.includes(data.status)) return { status: "failed", error: data?.error };
  return { status: "running" };
}

async function waitFor(id: string, timeoutMs: number): Promise<string> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 1200));
    const st = await taskState(id);
    if (st.status === "done") return st.output;
    if (st.status === "failed") throw new Error(`wavespeed task failed: ${st.error ?? ""}`);
  }
  throw new Error("wavespeed task timeout");
}

/** Удаляет задачи у провайдера: запрос и результат больше не отдаются (ТЗ §7). */
export async function deleteTasks(ids: string[]) {
  if (!ids.length) return;
  await fetch(`${API}/predictions/delete`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => console.warn("wavespeed delete", e));
}

const QWEN_LANG: Partial<Record<TwinLang, string>> = { en: "English", es: "Spanish", ru: "Russian" };

/**
 * Озвучивает текст голосом из образца. Этап 0: расшифровку образца НЕ передаём — с ней Qwen3
 * копирует и акцент, без неё берёт в основном тембр. Турецкого у Qwen3 нет — там OmniVoice.
 */
export async function cloneSpeak(refUrl: string, text: string, lang: TwinLang, timeoutMs = 80_000) {
  const qwen = QWEN_LANG[lang];
  const id = qwen
    ? await submit("wavespeed-ai/qwen3-tts/voice-clone", { audio: refUrl, text, language: qwen })
    : await submit("wavespeed-ai/omnivoice/voice-clone", { audio: refUrl, text });
  const url = await waitFor(id, timeoutMs);
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`wavespeed output ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  const mime = res.headers.get("content-type")?.split(";")[0] || (url.endsWith(".wav") ? "audio/wav" : "audio/mpeg");
  return { id, data, mime: mime === "audio/x-wav" ? "audio/wav" : mime };
}

export function submitLipsync(videoUrl: string, audioUrl: string) {
  return submit("wavespeed-ai/latentsync", { video: videoUrl, audio: audioUrl });
}

/** Ссылки, которые мы сами получили от WaveSpeed: только их сервер передаёт в задачи. */
export function isWavespeedMediaUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && url.hostname.endsWith(".cloudfront.net") && /^\/(media|output)\//.test(url.pathname);
  } catch {
    return false;
  }
}

export function isTaskId(v: unknown): v is string {
  return typeof v === "string" && /^[a-zA-Z0-9_-]{6,64}$/.test(v);
}
