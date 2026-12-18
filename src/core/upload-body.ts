import { LockfileInputError, MAX_LOCKFILE_BYTES } from "./upload-scan.ts";

export async function readDependencyUpload(request: Request): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > MAX_LOCKFILE_BYTES) {
    throw new LockfileInputError("Dependency file exceeds the 8 MiB upload limit");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new LockfileInputError("No dependency file was received");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_LOCKFILE_BYTES) {
        await reader.cancel();
        throw new LockfileInputError("Dependency file exceeds the 8 MiB upload limit");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}
