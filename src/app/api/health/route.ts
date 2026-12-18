import { connection } from "next/server";

// Проверка живости для деплоя и мониторинга (deploy/deploy.sh, deploy/monitor.py). Без внешних вызовов.
export async function GET() {
  await connection();
  return Response.json({ ok: true, version: process.env.APP_VERSION ?? "dev", uptime: Math.round(process.uptime()) });
}
