import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/events/[id]/resend/route";
import {
  EMAIL,
  bookingBody,
  cleanUp,
  crmBookings,
  db,
  holdCrm,
  insertAttempt,
  insertEvent,
  newEventId,
  setCrmMode,
  startFakeCrm,
  storedAttempts,
  storedEvents,
  wait,
  type FakeCrm,
} from "../helpers";

let crm: FakeCrm;

beforeEach(async () => {
  crm = await startFakeCrm();
  vi.stubEnv("CRM_URL", crm.url);
  vi.stubEnv("CRM_TIMEOUT_MS", "2000");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await crm.close();
  await cleanUp();
});

afterAll(() => db.end());

/** Presses "Send again" and returns the answer. */
async function resend(id: string): Promise<{ status: number; json: unknown }> {
  const response = await POST(
    new Request(`http://localhost/api/events/${id}/resend`, { method: "POST" }),
    { params: Promise.resolve({ id }) },
  );
  return { status: response.status, json: await response.json() };
}

/** An event that failed once. */
async function insertFailedEvent(): Promise<string> {
  const id = await insertEvent(bookingBody(), "failed");
  await insertAttempt(id, "crm_timeout", "2026-01-01T10:00:00Z");
  return id;
}

test("a failed event is sent and succeeds", async () => {
  const id = await insertFailedEvent();

  expect(await resend(id)).toEqual({
    status: 200,
    json: { outcome: "succeeded" },
  });
  expect(await storedEvents(id)).toMatchObject([{ status: "succeeded" }]);
  expect(await storedAttempts(id)).toHaveLength(2);
  expect(await crmBookings(id)).toHaveLength(1);
});

test("a pending event that was never processed can be sent", async () => {
  const id = await insertEvent();

  expect(await resend(id)).toEqual({
    status: 200,
    json: { outcome: "succeeded" },
  });
  expect(await storedAttempts(id)).toHaveLength(1);
});

test("a second failure gives a 200 with the new error code", async () => {
  const id = await insertFailedEvent();
  await setCrmMode("unauthorized");

  expect(await resend(id)).toEqual({
    status: 200,
    json: { outcome: "failed", errorCode: "crm_unauthorized" },
  });
  expect(await storedAttempts(id)).toHaveLength(2);
});

test("an event that already succeeded is not sent, and the answer says so", async () => {
  const id = await insertEvent(bookingBody(), "succeeded");

  expect(await resend(id)).toEqual({
    status: 200,
    json: { outcome: "already_succeeded" },
  });
  expect(crm.received).toEqual([]);
});

test("an event that is being sent right now gives a 409", async () => {
  const id = await insertFailedEvent();
  const release = holdCrm(crm);
  const first = resend(id);
  try {
    await vi.waitFor(() => expect(crm.received).toHaveLength(1));
    expect(await resend(id)).toEqual({
      status: 409,
      json: { outcome: "in_progress" },
    });
  } finally {
    release();
    await first;
  }
});

test("an unknown event gives a 404", async () => {
  expect(await resend(newEventId())).toEqual({
    status: 404,
    json: { outcome: "not_found" },
  });
});

test("if something breaks, the answer is a 500 with an error and no payload", async () => {
  const id = await insertFailedEvent();
  vi.stubEnv("CRM_URL", undefined);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const { status, json } = await resend(id);

  expect(status).toBe(500);
  expect(json).toEqual({ error: expect.any(String) });
  for (const text of [EMAIL, "Robin", "Haircut"]) {
    expect(JSON.stringify(json)).not.toContain(text);
    expect(String(logged.mock.calls)).not.toContain(text);
  }
  expect(await storedEvents(id)).toMatchObject([{ status: "failed" }]);
});

test("5 clicks at the same moment send a failed event exactly once", async () => {
  const id = await insertFailedEvent();
  crm.onRequest = () => wait(100); // keeps the first one busy while the others run

  const answers = await Promise.all(
    Array.from({ length: 5 }, () => resend(id)),
  );

  expect(
    answers.filter(
      ({ json }) => (json as { outcome: string }).outcome === "succeeded",
    ),
  ).toHaveLength(1);
  expect(crm.received).toHaveLength(1);
  expect(await crmBookings(id)).toHaveLength(1);
  expect(await storedAttempts(id)).toHaveLength(2);
});

test("after a crash between the CRM saving and us recording it, sending again adds no second booking", async () => {
  const id = await insertEvent();
  await db.query(
    "INSERT INTO mock_crm_bookings (idempotency_key, booking) VALUES ($1, $2)",
    [id, bookingBody()],
  );

  expect(await resend(id)).toEqual({
    status: 200,
    json: { outcome: "succeeded" },
  });
  expect(crm.received.map((request) => request.key)).toEqual([id]);
  expect(await storedEvents(id)).toMatchObject([{ status: "succeeded" }]);
  expect(await crmBookings(id)).toHaveLength(1);
});
