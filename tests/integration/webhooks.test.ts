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
  holdCrm,
  newEventId,
  rejectionsDuring,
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
      let response: Response | undefined;
      const rejections = await rejectionsDuring(async () => {
        response = await sendWebhook(id, bookingBody(), headers);
      });

      expect(response?.status).toBe(401);
      expect(rejections).toEqual([
        { id: expect.any(Number), rejected_at: expect.any(Date), reason },
      ]);
      expect(await storedEvents(id)).toEqual([]);
      expect(crm.received).toEqual([]);
    },
  );

  test("gets a 401 even if the rejection cannot be recorded", async () => {
    // Load a second copy of the app that points at a database that is not there.
    vi.stubEnv("DATABASE_URL", "postgresql://localhost:1/none");
    vi.resetModules();
    const appWithoutDatabase = await import("../helpers");

    const response = await appWithoutDatabase.sendWebhook(
      newEventId(),
      bookingBody(),
      { "x-event-signature": "0".repeat(64) },
    );

    expect(response.status).toBe(401);
  });
});

describe("without a WEBHOOK_SECRET", () => {
  test.each([
    ["empty", ""],
    ["missing", undefined],
  ])(
    "%s: gets a 500 and nothing is stored, even if signed with an empty secret",
    async (_name, secret) => {
      const id = newEventId();
      vi.stubEnv("WEBHOOK_SECRET", secret); // sendWebhook now signs with ""

      let response: Response | undefined;
      const rejections = await rejectionsDuring(async () => {
        response = await sendWebhook(id, bookingBody());
      });

      expect(response?.status).toBe(500);
      expect(await storedEvents(id)).toEqual([]);
      expect(rejections).toEqual([]);
      expect(crm.received).toEqual([]);
    },
  );
});

describe("storing comes before sending", () => {
  test("a slow CRM does not delay storing, even with more sends than connections", async () => {
    vi.stubEnv("CRM_TIMEOUT_MS", "10000");
    const release = holdCrm(crm);
    let finished = 0;
    const send = (id: string) =>
      sendWebhook(id, bookingBody()).finally(() => finished++);

    const sends = Array.from({ length: 15 }, () => send(newEventId()));
    try {
      await wait(300); // time for these sends to take every connection they can get
      const lastId = newEventId();
      sends.push(send(lastId));

      await vi.waitFor(
        async () =>
          expect(await storedEvents(lastId)).toMatchObject([
            { status: "pending" },
          ]),
        { timeout: 1000 },
      );
      expect(crm.received.length).toBeGreaterThan(0);
      expect(finished).toBe(0);
    } finally {
      release();
      await Promise.all(sends);
    }
  });

  test("if processing itself breaks, the sender gets a 200 and the event stays pending", async () => {
    const id = newEventId();
    vi.stubEnv("CRM_URL", undefined);

    const response = await sendWebhook(id, bookingBody());

    expect(response.status).toBe(200);
    expect(await storedEvents(id)).toMatchObject([{ status: "pending" }]);
    expect(await storedAttempts(id)).toEqual([]);
  });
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

  test("a redirect is not followed and is saved as crm_unknown_error", async () => {
    const id = newEventId();
    crm.onRequest = async () =>
      crm.received.length === 1
        ? new Response(null, { status: 307, headers: { location: crm.url } })
        : new Response("saved"); // only reached if the redirect is followed

    const response = await sendWebhook(id, bookingBody());

    expect(response.status).toBe(200);
    expect(crm.received).toHaveLength(1);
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
    // "latin1" writes \xff as one byte, which UTF-8 never uses. The rest is valid JSON.
    ["a byte that is not UTF-8", Buffer.from('{"service": "\xff"}', "latin1")],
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

  test("a duplicate of a failed event is not sent again", async () => {
    const id = newEventId();
    await setCrmMode("server_error");
    await sendWebhook(id, bookingBody());
    await setCrmMode("success");

    const duplicate = await sendWebhook(id, bookingBody());

    expect(duplicate.status).toBe(200);
    expect(crm.received).toHaveLength(1);
    await expectFailedOnce(id, "crm_server_error");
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

  test("never shows the full email when the booking holds a zero character, which is saved", async () => {
    const id = newEventId();
    const body = bookingBody({ customerName: "\0" });

    const output = await consoleOutput(() => sendWebhook(id, body));

    expect(output).not.toContain(EMAIL);
    expect(await storedEvents(id)).toMatchObject([{ status: "succeeded" }]);
    expect(await crmBookings(id)).toEqual([JSON.parse(body)]);
  });

  test("never shows the full email when the mock CRM cannot save the booking", async () => {
    const id = newEventId();
    // The database refuses this one ID. Its error then quotes the start of the booking.
    const body = JSON.stringify({ customerEmail: EMAIL });
    await db.query(
      `ALTER TABLE mock_crm_bookings ADD CONSTRAINT test_refuse_one_id
       CHECK (idempotency_key <> '${id}') NOT VALID`,
    );
    let output: string;
    try {
      output = await consoleOutput(() => sendWebhook(id, body));
    } finally {
      await db.query(
        "ALTER TABLE mock_crm_bookings DROP CONSTRAINT test_refuse_one_id",
      );
    }

    expect(output).not.toContain(EMAIL);
    await expectFailedOnce(id, "crm_server_error");
  });

  test("shows no payload text for a refused webhook", async () => {
    let output = "";
    await rejectionsDuring(async () => {
      output = await consoleOutput(() =>
        sendWebhook(newEventId(), bookingBody(), {
          "x-event-signature": "0".repeat(64),
        }),
      );
    });
    for (const text of ["bk_test", "Robin", "example.com", "Haircut"]) {
      expect(output).not.toContain(text);
    }
  });
});
