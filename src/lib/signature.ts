import { createHmac, timingSafeEqual } from "node:crypto";
import type { SignatureCheck, WebhookHeaders } from "./types.ts";

const MAX_AGE_SECONDS = 5 * 60;

/** Returns the HMAC SHA-256 (lowercase hex) of "eventId.timestamp.rawBody". */
export function createSignature(
  secret: string,
  eventId: string,
  timestamp: string,
  rawBody: Buffer,
): string {
  // The body goes in as bytes. Turning it into text first could change what was signed.
  return createHmac("sha256", secret)
    .update(`${eventId}.${timestamp}.`)
    .update(rawBody)
    .digest("hex");
}

/** Checks the headers, then the 5 minute window, then the signature. */
export function verifySignature(
  headers: WebhookHeaders,
  rawBody: Buffer,
  secret: string,
  now: Date,
): SignatureCheck {
  const { eventId, timestamp, signature } = headers;
  if (
    !isEventId(eventId) ||
    !isTimestamp(timestamp) ||
    !isSignature(signature)
  ) {
    return { ok: false, reason: "bad_headers" };
  }

  // An old timestamp may be a captured request that someone is sending again.
  const ageInSeconds = now.getTime() / 1000 - Number(timestamp);
  if (Math.abs(ageInSeconds) > MAX_AGE_SECONDS) {
    return { ok: false, reason: "timestamp_out_of_range" };
  }

  // A normal === stops at the first wrong character, and that timing could help someone
  // guess the signature. Both values are 64 characters, as timingSafeEqual requires.
  const expected = createSignature(secret, eventId, timestamp, rawBody);
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
    return { ok: false, reason: "signature_mismatch" };
  }
  return { ok: true, eventId };
}

function isEventId(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]{1,100}$/.test(value);
}

function isTimestamp(value: string | null): value is string {
  return (
    value !== null && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
  );
}

function isSignature(value: string | null): value is string {
  return value !== null && /^[0-9a-f]{64}$/.test(value);
}
