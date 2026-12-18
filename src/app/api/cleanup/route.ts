import { connection } from "next/server";
import { env } from "@/lib/server/env";
import { jsonError } from "@/lib/server/http";
import { sweepMedia } from "@/lib/server/media";

export const maxDuration = 60;

// Cron (vercel.json): медиа старше суток в Blob, если он подключён (ТЗ §7 «Приватность»).
// Задачи WaveSpeed удаляются сразу после генерации, загрузки провайдер стирает сам за 7 дней.
export async function GET(req: Request) {
  await connection();
  if (env.cronSecret && req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return jsonError(401, "unauthorized");
  const media = await sweepMedia(24 * 3600 * 1000);
  return Response.json({ media });
}
