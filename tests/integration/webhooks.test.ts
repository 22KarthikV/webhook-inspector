import { inspect } from "node:util";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import {
  EMAIL,
  bookingBody,
  cleanUp,
  crmBookings,
  db,
  newEventId,
  sendWebhook,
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

/** Checks the outcome shared by every failure after the event was stored. */
async function expectFailedOnce(id: string, errorCode: string) {
  expect(await storedEvents(id)).toMatchObject([{ status: "failed" }]);
  expect(await storedAttempts(id)).toEqual([
    { result: "failed", error_code: errorCode },
  ]);
}

describe("a valid webhook", () => {
  test("is stored, sent to the CRM with its ID as idempotency key, and succeeds", async () => {
    const id = newEventId();
    const body = bookingBody();

    const response = await sendWebhook(id, body);

    expect(response.status).toBe(200);
    expect(await storedEvents(id)).toEqual([
      { raw_body: Buffer.from(body), status: "succeeded" },
    ]);
    expect(await storedAttempts(id)).toEqual([
      { result: "succeeded", error_code: null },
    ]);
    expect(crm.received.map((request) => request.key)).toEqual([id]);
    expect(await crmBookings(id)).toEqual([JSON.parse(body)]);
  });

  test("is already stored as pending when the CRM receives the booking", async () => {
    const id = newEventId();
    let seenByCrm: unknown;
    crm.onRequest = async () => {
      seenByCrm = await storedEvents(id);
    };

    await sendWebhook(id, bookingBody());

    expect(seenByCrm).toMatchObject([{ status: "pending" }]);
  });
});

describe("a refused webhook", () => {
  const oldTimestamp = String(Math.floor(Date.now() / 1000) - 600);
  const refusals: { reason: string; headers: Record<string, string> }[] = [
    { reason: "bad_headers", headers: { "x-event-signature": "not-hex" } },
    {
      reason: "timestamp_out_of_range",
      headers: { "x-event-timestamp": oldTimestamp },
    },
    {
      reason: "signature_mismatch",
      headers: { "x-event-signature": "0".repeat(64) },
    },
  ];

  test.each(refusals)(
    "$reason: gets a 401, and only the time and reason are saved",
    async ({ reason, headers }) => {
      const id = newEventId();
      const { rows: before } = await db.query(
        "SELECT coalesce(max(id), 0) AS id FROM rejections",
      );

      const response = await sendWebhook(id, bookingBody(), headers);

      const { rows } = await db.query(
        "DELETE FROM rejections WHERE id > $1 RETURNING *",
        [before[0].id],
      );
      expect(response.status).toBe(401);
      expect(rows).toEqual([
        { id: expect.any(Number), rejected_at: expect.any(Date), reason },
      ]);
      expect(await storedEvents(id)).toEqual([]);
      expect(crm.received).toEqual([]);
    },
  );
});

describe("when the CRM fails, the sender still gets a 200", () => {
  test.each([
    ["timeout", "crm_timeout"],
    ["server_error", "crm_server_error"],
    ["unauthorized", "crm_unauthorized"],
    ["missing_field", "crm_missing_field"],
  ] as const)("mock CRM mode %s is saved as %s", async (mode, errorCode) => {
    const id = newEventId();
    vi.stubEnv("CRM_TIMEOUT_MS", "200");
    await setCrmMode(mode);

    const response = await sendWebhook(id, bookingBody());

    expect(response.status).toBe(200);
    await expectFailedOnce(id, errorCode);
  });

  test("an unexpected answer is saved as crm_unknown_error", async () => {
    const id = newEventId();
    crm.onRequest = async () => new Response("what?", { status: 404 });

    const response = await sendWebhook(id, bookingBody());

    expect(response.status).toBe(200);
    await expectFailedOnce(id, "crm_unknown_error");
  });

  test("a refused connection is saved as crm_unknown_error", async () => {
    const id = newEventId();
    await crm.close();

    const response = await sendWebhook(id, bookingBody());

    expect(response.status).toBe(200);
    await expectFailedOnce(id, "crm_unknown_error");
  });
});

describe("a signed body that is not a booking", () => {
  test.each([
    ["broken JSON", Buffer.from('{"bookingId": "bk_1",')],
    ["an empty body", Buffer.from("")],
    ["a zero byte", Buffer.from('{"bookingId": "\0"}')],
    ["bytes that are not UTF-8", Buffer.from([0x7b, 0xff, 0xfe, 0x00])],
  ])(
    "%s is stored byte for byte, fails with invalid_json and is not sent",
    async (_name, body) => {
      const id = newEventId();

      const response = await sendWebhook(id, body);

      expect(response.status).toBe(200);
      expect((await storedEvents(id))[0]?.raw_body).toEqual(body);
      await expectFailedOnce(id, "invalid_json");
      expect(crm.received).toEqual([]);
    },
  );

  test.each(["null", "5", "[]"])(
    "valid JSON that is not an object does not crash: %s",
    async (body) => {
      const id = newEventId();

      const response = await sendWebhook(id, body);

      expect(response.status).toBe(200);
      const [event] = await storedEvents(id);
      expect(event?.raw_body.toString()).toBe(body);
      expect(event?.status).not.toBe("pending");
      expect(await storedAttempts(id)).toHaveLength(1);
    },
  );
});

describe("the same event ID twice", () => {
  test("one after the other: both get a 200, the first body is kept, sent once", async () => {
    const id = newEventId();
    const firstBody = bookingBody({ service: "First" });

    const first = await sendWebhook(id, firstBody);
    const second = await sendWebhook(id, bookingBody({ service: "Second" }));

    expect([first.status, second.status]).toEqual([200, 200]);
    const events = await storedEvents(id);
    expect(events.map((event) => event.raw_body.toString())).toEqual([
      firstBody,
    ]);
    expect(crm.received).toHaveLength(1);
    expect(await storedAttempts(id)).toHaveLength(1);
  });

  test("at the same moment: both get a 200, one event, sent once", async () => {
    const id = newEventId();
    crm.onRequest = () => wait(100); // keeps the first one busy while the second runs

    const responses = await Promise.all([
      sendWebhook(id, bookingBody()),
      sendWebhook(id, bookingBody()),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await storedEvents(id)).toMatchObject([{ status: "succeeded" }]);
    expect(crm.received).toHaveLength(1);
    expect(await storedAttempts(id)).toHaveLength(1);
  });
});

describe("the console", () => {
  /** Runs the action and returns everything it wrote to the console, as text. */
  async function consoleOutput(action: () => Promise<unknown>) {
    const methods = ["log", "info", "warn", "error", "debug"] as const;
    const spies = methods.map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    await action();
    return inspect(
      spies.map((spy) => spy.mock.calls),
      { depth: null },
    );
  }

  test.each(["success", "server_error", "timeout"] as const)(
    "never shows the full email when the CRM mode is %s",
    async (mode) => {
      vi.stubEnv("CRM_TIMEOUT_MS", "200");
      await setCrmMode(mode);
      const output = await consoleOutput(() =>
        sendWebhook(newEventId(), bookingBody()),
      );
      expect(output).not.toContain(EMAIL);
    },
  );

  test("never shows the full email when the JSON is broken", async () => {
    // A JSON error message quotes the text around the mistake: here, the email.
    const output = await consoleOutput(() => sendWebhook(newEventId(), EMAIL));
    expect(output).not.toContain(EMAIL);
  });

  test("never shows the full email when the mock CRM cannot save the booking", async () => {
    // Valid JSON, but PostgreSQL refuses \u0000 and quotes the text before it.
    const body = `{"customerEmail":"${EMAIL}","customerName":"\\u0000"}`;
    const output = await consoleOutput(() => sendWebhook(newEventId(), body));
    expect(output).not.toContain(EMAIL);
  });

  test("shows no payload text for a refused webhook", async () => {
    const { rows: before } = await db.query(
      "SELECT coalesce(max(id), 0) AS id FROM rejections",
    );
    const output = await consoleOutput(() =>
      sendWebhook(newEventId(), bookingBody(), {
        "x-event-signature": "0".repeat(64),
      }),
    );
    await db.query("DELETE FROM rejections WHERE id > $1", [before[0].id]);
    for (const text of ["bk_test", "Robin", "example.com", "Haircut"]) {
      expect(output).not.toContain(text);
    }
  });
});
