import type { SignatureCheck, WebhookHeaders } from "./types.ts";

/** Will return the HMAC SHA-256 (hex) of "eventId.timestamp.rawBody". */
export function createSignature(
  secret: string,
  eventId: string,
  timestamp: string,
  rawBody: Buffer,
): string {
  throw new Error("Not implemented: createSignature");
}

/** Will check the headers, the 5 minute window and the signature, in constant time. */
export function verifySignature(
  headers: WebhookHeaders,
  rawBody: Buffer,
  secret: string,
  now: Date,
): SignatureCheck {
  throw new Error("Not implemented: verifySignature");
}
