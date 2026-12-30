// Sends 50 invented bookings to a running app as real signed webhooks. Some of them fail.
// The event IDs are fixed, so running it twice creates no duplicates.
// If you stop it early, run it again: a full run puts the mock CRM back to normal.
// Usage: npm run seed [-- <address of the app>]
import { createSignature } from "../src/lib/signature.ts";
import {
  HEADER_EVENT_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from "../src/lib/types.ts";
import type { Booking, CrmMode } from "../src/lib/types.ts";

const FIRST_NAMES = [
  "Alex",
  "Billie",
  "Casey",
  "Dana",
  "Eden",
  "Frankie",
  "Jamie",
  "Noor",
  "Robin",
  "Sasha",
];
// 10 first names and 7 last names give 70 different pairs, enough for 50 customers.
const LAST_NAMES = [
  "Applewood",
  "Brightwater",
  "Cloverfield",
  "Dunmere",
  "Elmsworth",
  "Fernhollow",
  "Goldleaf",
];
const SERVICES = ["Haircut", "Massage", "Dental check", "Yoga class"];

type Group = {
  count: number;
  crmMode: CrmMode;
  toBody: (booking: Booking) => string;
};

const GROUPS: Group[] = [
  { count: 28, crmMode: "success", toBody: (b) => JSON.stringify(b) },
  // Cut off in the middle, so it is not valid JSON and never reaches the CRM.
  {
    count: 6,
    crmMode: "success",
    toBody: (b) => JSON.stringify(b).slice(0, 80),
  },
  { count: 4, crmMode: "timeout", toBody: (b) => JSON.stringify(b) },
  { count: 4, crmMode: "server_error", toBody: (b) => JSON.stringify(b) },
  { count: 4, crmMode: "unauthorized", toBody: (b) => JSON.stringify(b) },
  // JSON.stringify leaves out undefined, so the email is really missing.
  {
    count: 4,
    crmMode: "missing_field",
    toBody: (b) => JSON.stringify({ ...b, customerEmail: undefined }),
  },
];

const appUrl = process.argv[2] ?? "http://localhost:3000";
const secret = requireEnv("WEBHOOK_SECRET");
const password = requireEnv("APP_PASSWORD");

try {
  await sendAllGroups();
} catch (error) {
  console.error("Seeding stopped:", error);
  process.exitCode = 1;
} finally {
  // Otherwise the app would keep failing on purpose after this script ends.
  await setCrmMode("success");
}

async function sendAllGroups(): Promise<void> {
  let sent = 0;
  for (const { count, crmMode, toBody } of GROUPS) {
    await setCrmMode(crmMode);
    const numbers = Array.from({ length: count }, (_, i) => sent + i + 1);
    // All at once, so that the group with timeouts waits only once.
    const answers = await Promise.all(
      numbers.map((n) => sendWebhook(eventId(n), toBody(createBooking(n)))),
    );
    sent += count;
    report(`${eventId(sent - count + 1)} to ${eventId(sent)}`, answers);
  }
}

function eventId(number: number): string {
  return `evt_sample_${String(number).padStart(3, "0")}`;
}

function createBooking(number: number): Booking {
  const first = pick(FIRST_NAMES, number);
  const last = pick(LAST_NAMES, number);
  return {
    bookingId: `booking_sample_${number}`,
    customerName: `${first} ${last}`,
    customerEmail: `${first}.${last}@example.com`.toLowerCase(),
    service: pick(SERVICES, number),
    startsAt: new Date(Date.UTC(2030, 0, number, 10)).toISOString(),
  };
}

/** Goes around the list again when the number is larger than the list. */
function pick(list: string[], number: number): string {
  return list[number % list.length]!;
}

/** Returns the answer as text, for example '200 {"received":true,"duplicate":false}'. */
async function sendWebhook(id: string, body: string): Promise<string> {
  const rawBody = Buffer.from(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(new URL("/api/webhooks", appUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [HEADER_EVENT_ID]: id,
      [HEADER_TIMESTAMP]: timestamp,
      [HEADER_SIGNATURE]: createSignature(secret, id, timestamp, rawBody),
    },
    body: rawBody,
  });
  return `${response.status} ${await response.text()}`;
}

async function setCrmMode(mode: CrmMode): Promise<void> {
  const userAndPassword = Buffer.from(`seed:${password}`).toString("base64");
  const response = await fetch(new URL("/api/mock-crm", appUrl), {
    method: "PUT",
    headers: { authorization: `Basic ${userAndPassword}` },
    body: JSON.stringify({ mode }),
  });
  if (!response.ok) {
    throw new Error(
      `Could not set the mock CRM to "${mode}": ${response.status}`,
    );
  }
}

/** Prints how often each answer came back. Any answer but 200 makes the script fail. */
function report(events: string, answers: string[]): void {
  for (const answer of new Set(answers)) {
    const count = answers.filter((other) => other === answer).length;
    console.log(`${events}: ${count} x ${answer}`);
  }
  if (answers.some((answer) => !answer.startsWith("200 "))) {
    process.exitCode = 1;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set.`);
    process.exit(1);
  }
  return value;
}
