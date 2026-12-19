import { getChallenge } from "@/lib/server/challenges";
import { jsonError } from "@/lib/server/http";

// GET /api/challenge/<id> — публичная карточка автора, без ключей и результатов друзей.
export async function GET(_req: Request, ctx: RouteContext<"/api/challenge/[id]">) {
  const { id } = await ctx.params;
  const c = await getChallenge(id);
  return c ? Response.json(c) : jsonError(404, "not found");
}
