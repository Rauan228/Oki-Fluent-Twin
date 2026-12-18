import { env, integrations } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { allowDaily, allowRequest, clientIp } from "@/lib/server/sessions";
import { isWavespeedMediaUrl, submitLipsync } from "@/lib/server/wavespeed";

// POST /api/twin/video — видео пользователя + аудио двойника → задача липсинка (ТЗ §5.5 T-5).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { videoUrl?: string; audioUrl?: string } | null;
  if (!integrations().lipsync) return Response.json({ status: "skipped" });
  if (!body || !isWavespeedMediaUrl(body.videoUrl) || !isWavespeedMediaUrl(body.audioUrl)) return jsonError(400, "bad media urls");
  if (!(await allowRequest(clientIp(req), "lipsync", env.twinPerHour))) return jsonError(429, "rate-limited");
  if (!(await allowDaily("lipsync", env.dailyLipsync))) return Response.json({ status: "skipped" });
  try {
    return Response.json({ jobId: await submitLipsync(body.videoUrl, body.audioUrl) });
  } catch (e) {
    console.error("lipsync submit", e);
    return jsonError(502, "lipsync-failed");
  }
}
