import { submitResult, type ResultBody } from "@/lib/server/challenges";
import { jsonError, readJson } from "@/lib/server/http";
import { allowRequest, clientIp } from "@/lib/server/sessions";

// POST /api/challenge/<id>/results — результат друга: { name, score, hardPhoneme, speakingType, demo, resultId?, token? }.
// Первый ответ выдаёт { id, token }; с ними тот же друг уточняет свой результат (например, когда откроется тип).
export async function POST(req: Request, ctx: RouteContext<"/api/challenge/[id]/results">) {
  const { id } = await ctx.params;
  const body = await readJson<ResultBody>(req, 2_000);
  if (!body) return jsonError(400, "bad input");
  if (!(await allowRequest(clientIp(req), "challenge-result", 40))) return jsonError(429, "rate-limited");
  const r = await submitResult(id, body);
  if (r === "missing") return jsonError(404, "not found");
  if (r === "full") return jsonError(429, "challenge full");
  if (r === "forbidden") return jsonError(403, "forbidden");
  if (r === "demo") return jsonError(409, "demo result for a live challenge");
  return Response.json(r);
}
