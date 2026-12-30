import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { getEvent, listEvents, processEvent } from "@/lib/events";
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
  vi.unstubAllEnvs();
  await crm.close();
  await cleanUp();
});

afterAll(() => db.end());

describe("processEvent", () => {
  test("two calls at the same moment: one sends, the other gets in_progress without waiting", async () => {
    const id = await insertEvent();
    const release = holdCrm(crm);
    const calls = [processEvent(id), processEvent(id)];
    try {
      // The CRM is still holding the booking, so only the call that did not send can answer.
      const firstAnswer = await Promise.race([...calls, wait(1000)]);
      expect(firstAnswer).toEqual({ outcome: "in_progress" });
    } finally {
      release();
      await Promise.all(calls);
    }

    expect(await Promise.all(calls)).toContainEqual({ outcome: "succeeded" });
    expect(crm.received).toHaveLength(1);
    expect(await storedAttempts(id)).toHaveLength(1);
  });

  test("an event that already succeeded is not sent again", async () => {
    const id = await insertEvent(bookingBody(), "succeeded");
    await insertAttempt(id, null, "2030-01-01T10:00:00Z");

    expect(await processEvent(id)).toEqual({ outcome: "already_succeeded" });
    expect(crm.received).toEqual([]);
    expect(await storedAttempts(id)).toHaveLength(1);
  });

  test("an unknown ID gives not_found", async () => {
    expect(await processEvent(newEventId())).toEqual({ outcome: "not_found" });
    expect(crm.received).toEqual([]);
  });

  test("a failed event can be processed again and then succeeds", async () => {
    const id = await insertEvent();
    await setCrmMode("server_error");
    expect(await processEvent(id)).toEqual({
      outcome: "failed",
      errorCode: "crm_server_error",
    });

    await setCrmMode("success");
    expect(await processEvent(id)).toEqual({ outcome: "succeeded" });

    expect(await storedEvents(id)).toMatchObject([{ status: "succeeded" }]);
    expect(await storedAttempts(id)).toEqual([
      { result: "failed", error_code: "crm_server_error" },
      { result: "succeeded", error_code: null },
    ]);
    expect(await crmBookings(id)).toHaveLength(1);
  });
});

describe("listEvents", () => {
  async function listed(id: string) {
    return (await listEvents()).find((event) => event.id === id);
  }

  test("shows a masked email and the error code of the latest attempt", async () => {
    const id = await insertEvent(bookingBody(), "failed");
    await insertAttempt(id, "crm_timeout", "2030-01-01T10:00:00Z");
    await insertAttempt(id, "crm_unauthorized", "2030-01-01T11:00:00Z");

    expect(await listed(id)).toEqual({
      id,
      status: "failed",
      receivedAt: expect.any(Date),
      maskedEmail: "r***@example.com",
      lastErrorCode: "crm_unauthorized",
    });
  });

  test("shows no error code once a later attempt succeeded", async () => {
    const id = await insertEvent(bookingBody(), "succeeded");
    await insertAttempt(id, "crm_timeout", "2030-01-01T10:00:00Z");
    await insertAttempt(id, null, "2030-01-01T11:00:00Z");

    expect(await listed(id)).toMatchObject({
      status: "succeeded",
      lastErrorCode: null,
    });
  });

  test("shows an event that was never processed as pending, with no error", async () => {
    const id = await insertEvent();
    expect(await listed(id)).toMatchObject({
      status: "pending",
      lastErrorCode: null,
    });
  });

  test.each([
    ["broken JSON", `{"customerEmail": "${EMAIL}",`],
    ["null", "null"],
    ["an email that is not text", bookingBody({ customerEmail: 5 })],
  ])("shows no email for %s", async (_name, body) => {
    const id = await insertEvent(body);
    expect((await listed(id))?.maskedEmail).toBeNull();
  });
});

describe("getEvent", () => {
  test("returns the body as received and the attempts, newest first", async () => {
    const body = '{"broken": ';
    const id = await insertEvent(body, "failed");
    await insertAttempt(id, "crm_timeout", "2030-01-01T10:00:00Z");
    await insertAttempt(id, "invalid_json", "2030-01-01T11:00:00Z");

    expect(await getEvent(id)).toEqual({
      id,
      status: "failed",
      receivedAt: expect.any(Date),
      rawBody: body,
      attempts: [
        {
          id: expect.any(Number),
          attemptedAt: new Date("2030-01-01T11:00:00Z"),
          result: "failed",
          errorCode: "invalid_json",
        },
        {
          id: expect.any(Number),
          attemptedAt: new Date("2030-01-01T10:00:00Z"),
          result: "failed",
          errorCode: "crm_timeout",
        },
      ],
    });
  });

  test("an unknown ID gives null", async () => {
    expect(await getEvent(newEventId())).toBeNull();
  });
});
