export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public nextTick?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function apiError(error: unknown) {
  if (error instanceof ApiError) {
    return json({ error: error.message, nextTick: error.nextTick }, error.status);
  }
  const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
  console.error("Permintaan papan peringkat gagal.", code);
  return json({ error: "Papan peringkat sedang tidak tersedia." }, 503);
}

export async function readObject(request: Request): Promise<Record<string, unknown>> {
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim();
  if (!request.body || mediaType !== "application/json") {
    throw new ApiError(400, "Kirim data dalam format JSON.");
  }

  const decoder = new TextDecoder();
  const reader = request.body.getReader();
  let byteLength = 0;
  let text = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      byteLength += chunk.value.byteLength;
      if (byteLength > 8192) {
        await reader.cancel();
        throw new ApiError(413, "Data percobaan terlalu besar.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }

  let value: unknown;
  try {
    value = JSON.parse(text + decoder.decode());
  } catch {
    throw new ApiError(400, "Data percobaan tidak terbaca.");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "Data percobaan harus berbentuk objek.");
  }
  return value as Record<string, unknown>;
}
