import { integrations } from "@/lib/server/env";
import { isTaskId, taskState } from "@/lib/server/wavespeed";

// GET /api/twin/video/:jobId — статус липсинка; клиент опрашивает до 120 с (ТЗ §5.5 T-6).
// Готовое видео отдаём ссылкой провайдера: оно живёт до 7 дней и нужно только в этой сессии.
export async function GET(_req: Request, ctx: RouteContext<"/api/twin/video/[jobId]">) {
  const { jobId } = await ctx.params;
  if (!integrations().lipsync || !isTaskId(jobId)) return Response.json({ status: "failed" });
  try {
    const st = await taskState(jobId);
    if (st.status === "done") return Response.json({ status: "done", videoUrl: st.output });
    return Response.json({ status: st.status === "running" ? "running" : "failed" });
  } catch (e) {
    console.error("lipsync status", e);
    return Response.json({ status: "failed" });
  }
}
