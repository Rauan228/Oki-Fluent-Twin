import "server-only";

export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function fileBuffer(form: FormData, field: string, maxBytes: number): Promise<Buffer | null> {
  const f = form.get(field);
  if (!(f instanceof Blob) || f.size === 0 || f.size > maxBytes) return null;
  return Buffer.from(await f.arrayBuffer());
}
