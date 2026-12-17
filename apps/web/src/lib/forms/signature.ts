/** Signature images arrive as PNG data URLs from the signature pad. Safe for client and server. */

export const SIGNATURE_PREFIX = "data:image/png;base64,";
export const MAX_SIGNATURE_BYTES = 500 * 1024;
/** Base64 of the 8-byte PNG signature (\x89PNG\r\n\x1a\n). */
const PNG_MAGIC_BASE64 = "iVBORw0KGgo";

/** Decoded size of a base64 payload, without decoding it. */
export function base64ByteLength(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export type SignatureProblem = "missing" | "format" | "size";

export function checkSignatureDataUrl(value: unknown): SignatureProblem | null {
  if (typeof value !== "string" || value.length === 0) return "missing";
  if (!value.startsWith(SIGNATURE_PREFIX)) return "format";
  const base64 = value.slice(SIGNATURE_PREFIX.length);
  // Cheap length guard before running a regex over a huge string.
  if (base64.length > Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 4) return "size";
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return "format";
  if (!base64.startsWith(PNG_MAGIC_BASE64)) return "format";
  const bytes = base64ByteLength(base64);
  if (bytes > MAX_SIGNATURE_BYTES) return "size";
  if (bytes < 67) return "format"; // smaller than any valid PNG
  return null;
}
