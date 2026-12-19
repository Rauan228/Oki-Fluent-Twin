import "server-only";

export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function fileBuffer(form: FormData, field: string, maxBytes: number): Promise<Buffer | null> {
  const f = form.get(field);
  if (!(f instanceof Blob) || f.size === 0 || f.size > maxBytes) return null;
  return Buffer.from(await f.arrayBuffer());
}

/** JSON-тело не больше maxBytes; иначе или при ошибке разбора — null. */
export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 8_000): Promise<T | null> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return null;
  const text = await req.text().catch(() => "");
  if (!text || text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as T) : null;
  } catch {
    return null;
  }
}
