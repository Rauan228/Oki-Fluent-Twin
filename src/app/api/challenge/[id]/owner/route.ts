import { ownerResults } from "@/lib/server/challenges";
import { jsonError, readJson } from "@/lib/server/http";
import { allowRequest, clientIp } from "@/lib/server/sessions";

// POST /api/challenge/<id>/owner — { ownerToken } → результаты друзей. Ключ в теле, а не в адресе: не попадёт в логи nginx.
// POST, а не GET с заголовком: CORS на VPS пропускает только Content-Type.
export async function POST(req: Request, ctx: RouteContext<"/api/challenge/[id]/owner">) {
  const { id } = await ctx.params;
  const body = await readJson<{ ownerToken?: unknown }>(req, 500);
  if (!body) return jsonError(400, "bad input");
  // Опрос раз в 15 с из открытой вкладки — 240 в час; лимит с запасом на несколько вкладок.
  if (!(await allowRequest(clientIp(req), "challenge-owner", 900))) return jsonError(429, "rate-limited");
  const results = await ownerResults(id, body.ownerToken);
  return results ? Response.json({ results }) : jsonError(403, "forbidden");
}
