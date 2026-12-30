// Signs one invented booking and sends it, as the booking platform would.
// Usage: npm run send-sample [-- <url>]
import { randomUUID } from "node:crypto";
import { createSignature } from "../src/lib/signature.ts";
import {
  HEADER_EVENT_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from "../src/lib/types.ts";
import type { Booking } from "../src/lib/types.ts";

const url = process.argv[2] ?? "http://localhost:3000/api/webhooks";
const secret = process.env.WEBHOOK_SECRET;
if (!secret) {
  console.error("WEBHOOK_SECRET is not set.");
  process.exit(1);
}

const booking: Booking = {
  bookingId: `booking_${randomUUID()}`,
  customerName: "Sample Customer",
  customerEmail: "sample.customer@example.com",
  service: "Haircut",
  startsAt: "2030-01-15T10:00:00Z",
};
const rawBody = Buffer.from(JSON.stringify(booking));
const eventId = `evt_${randomUUID()}`;
const timestamp = String(Math.floor(Date.now() / 1000));

try {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [HEADER_EVENT_ID]: eventId,
      [HEADER_TIMESTAMP]: timestamp,
      [HEADER_SIGNATURE]: createSignature(secret, eventId, timestamp, rawBody),
    },
    body: rawBody,
  });
  console.log(`Sent ${eventId} to ${url}`);
  console.log(`Answer: ${response.status} ${await response.text()}`);
} catch (error) {
  console.error(`Could not reach ${url}:`, error);
  process.exitCode = 1;
}
