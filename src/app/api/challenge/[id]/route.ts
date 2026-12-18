import { getChallenge } from "@/lib/server/challenges";
import { jsonError } from "@/lib/server/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/challenge/[id]">) {
  const { id } = await ctx.params;
  const c = await getChallenge(id);
  return c ? Response.json(c) : jsonError(404, "not found");
}
