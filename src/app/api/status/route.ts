import { connection } from "next/server";
import { integrations } from "@/lib/server/env";

// Какие интеграции подключены: интерфейс помечает заглушки, README ссылается сюда.
export async function GET() {
  await connection();
  return Response.json(integrations());
}
