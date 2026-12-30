import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { createSignature, verifySignature } from "@/lib/signature";
import type { WebhookHeaders } from "@/lib/types";

const secret = "test-secret";
const eventId = "evt_known_1";
const timestamp = "1700000000";
const now = new Date(1700000000 * 1000);
const body = Buffer.from('{"bookingId":"bk_1"}');

// printf '%s' 'evt_known_1.1700000000.{"bookingId":"bk_1"}' | openssl dgst -sha256 -hmac test-secret
const knownSignature =
  "a8c5210d84967892391947a118cb37231e710cee9eacfb38c48bc9308557f631";

/** Correct headers, signed here and not with createSignature. */
function signedHeaders(
  id = eventId,
  time = timestamp,
  rawBody = body,
): WebhookHeaders {
  const signature = createHmac("sha256", secret)
    .update(`${id}.${time}.`)
    .update(rawBody)
    .digest("hex");
  return { eventId: id, timestamp: time, signature };
}

test("createSignature gives the same lowercase hex as openssl", () => {
  expect(createSignature(secret, eventId, timestamp, body)).toBe(
    knownSignature,
  );
});

test("the signature made by openssl is accepted", () => {
  const headers = { eventId, timestamp, signature: knownSignature };
  expect(verifySignature(headers, body, secret, now)).toEqual({
    ok: true,
    eventId,
  });
});

test("a body that is not UTF-8 is checked on its exact bytes", () => {
  // Decoded as text, both bodies would become the same replacement character.
  const sent = Buffer.from([0xff]);
  const changed = Buffer.from([0xfe]);
  const headers = signedHeaders(eventId, timestamp, sent);

  expect(verifySignature(headers, sent, secret, now).ok).toBe(true);
  expect(verifySignature(headers, changed, secret, now).ok).toBe(false);
});

describe("signature_mismatch: something changed after signing", () => {
  const mismatch = { ok: false, reason: "signature_mismatch" };

  test("the body", () => {
    const changed = Buffer.from('{"bookingId":"bk_2"}');
    expect(verifySignature(signedHeaders(), changed, secret, now)).toEqual(
      mismatch,
    );
  });

  test("the event ID", () => {
    const headers = { ...signedHeaders(), eventId: "evt_known_2" };
    expect(verifySignature(headers, body, secret, now)).toEqual(mismatch);
  });

  test("the timestamp", () => {
    const headers = { ...signedHeaders(), timestamp: "1700000001" };
    expect(verifySignature(headers, body, secret, now)).toEqual(mismatch);
  });

  test("the secret", () => {
    expect(verifySignature(signedHeaders(), body, "other", now)).toEqual(
      mismatch,
    );
  });
});

describe("bad_headers", () => {
  const badHeaders: [string, WebhookHeaders][] = [
    ["missing event ID", { ...signedHeaders(), eventId: null }],
    ["missing timestamp", { ...signedHeaders(), timestamp: null }],
    ["missing signature", { ...signedHeaders(), signature: null }],
    // These are signed correctly, so only the format can be the reason.
    ["event ID with a dot", signedHeaders("evt.1")],
    ["event ID with a space", signedHeaders("evt 1")],
    ["empty event ID", signedHeaders("")],
    ["event ID of 101 characters", signedHeaders("a".repeat(101))],
    ["timestamp that is a word", signedHeaders(eventId, "yesterday")],
    ["empty timestamp", signedHeaders(eventId, "")],
    ["timestamp in exponent form", signedHeaders(eventId, "1.7e9")],
    ["signature too short", { ...signedHeaders(), signature: "abc123" }],
    ["signature too long", { ...signedHeaders(), signature: "a".repeat(66) }],
    ["signature not hex", { ...signedHeaders(), signature: "z".repeat(64) }],
    [
      "signature in uppercase",
      { ...signedHeaders(), signature: knownSignature.toUpperCase() },
    ],
    // 64 characters but 128 bytes: a careless constant-time compare throws here.
    ["signature not ASCII", { ...signedHeaders(), signature: "é".repeat(64) }],
  ];

  test.each(badHeaders)("%s", (_name, headers) => {
    expect(verifySignature(headers, body, secret, now)).toEqual({
      ok: false,
      reason: "bad_headers",
    });
  });

  test("an event ID of 100 letters, digits, _ and - is fine", () => {
    const longest = "aZ09_-".padEnd(100, "x");
    expect(verifySignature(signedHeaders(longest), body, secret, now)).toEqual({
      ok: true,
      eventId: longest,
    });
  });
});

describe("the 5 minute window", () => {
  test.each([-300, 300])("%i seconds from now is accepted", (seconds) => {
    const headers = signedHeaders(eventId, String(1700000000 + seconds));
    expect(verifySignature(headers, body, secret, now).ok).toBe(true);
  });

  test.each([-301, 301])("%i seconds from now is refused", (seconds) => {
    const headers = signedHeaders(eventId, String(1700000000 + seconds));
    expect(verifySignature(headers, body, secret, now)).toEqual({
      ok: false,
      reason: "timestamp_out_of_range",
    });
  });
});
