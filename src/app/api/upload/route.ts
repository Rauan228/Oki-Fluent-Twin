import { integrations } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { allowRequest, clientIp } from "@/lib/server/sessions";
import { createUploadSlot } from "@/lib/server/wavespeed";

const TYPES = ["video/mp4", "video/webm", "video/quicktime"];

// POST /api/upload — слот прямой загрузки видео записи (нужно только для липсинка).
// Браузер грузит файл сам: тело функции на Vercel ограничено 4.5 МБ.
export async function POST(req: Request) {
  if (!integrations().lipsync) return jsonError(503, "lipsync disabled");
  const b = (await req.json().catch(() => null)) as { size?: number; type?: string } | null;
  const type = String(b?.type ?? "").split(";")[0];
  const size = Number(b?.size);
  if (!TYPES.includes(type) || !(size > 0 && size <= 30 * 1024 * 1024)) return jsonError(400, "bad video");
  if (!(await allowRequest(clientIp(req), "upload", 30))) return jsonError(429, "rate-limited");
  try {
    const ext = type === "video/webm" ? "webm" : type === "video/quicktime" ? "mov" : "mp4";
    return Response.json(await createUploadSlot(`recording.${ext}`, size, type));
  } catch (e) {
    console.error("upload slot", e);
    return jsonError(502, "upload-failed");
  }
}
