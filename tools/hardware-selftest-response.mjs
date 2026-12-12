export const MAX_HARDWARE_SELFTEST_RESPONSE_BYTES = 2 * 1024 * 1024;

export async function readBoundedHardwareResponse(response) {
  if (!response.body) return '';
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    if (!(chunk instanceof Uint8Array)) {
      const error = new Error('SELFTEST_RESPONSE_CHUNK_INVALID');
      error.code = 'SELFTEST_RESPONSE_CHUNK_INVALID';
      throw error;
    }
    if (chunk.byteLength > MAX_HARDWARE_SELFTEST_RESPONSE_BYTES - size) {
      const error = new Error('SELFTEST_RESPONSE_TOO_LARGE');
      error.code = 'SELFTEST_RESPONSE_TOO_LARGE';
      throw error;
    }
    size += chunk.byteLength;
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks, size).toString('utf8');
}
