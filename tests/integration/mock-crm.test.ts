import { afterAll, afterEach, expect, test, vi } from "vitest";
import { POST, PUT } from "@/app/api/mock-crm/route";
import { bookingBody, cleanUp, crmBookings, db, newEventId } from "../helpers";

const url = "http://localhost/api/mock-crm";

function sendBooking(key: string): Promise<Response> {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: bookingBody(),
    }),
  );
}

function putMode(mode: string): Promise<Response> {
  return PUT(
    new Request(url, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode }),
    }),
  );
}

afterEach(async () => {
  vi.unstubAllEnvs();
  await cleanUp();
});

afterAll(() => db.end());

test("the same idempotency key twice stores one booking", async () => {
  const key = newEventId();

  const first = await sendBooking(key);
  const second = await sendBooking(key);

  expect([first.ok, second.ok]).toEqual([true, true]);
  expect(await crmBookings(key)).toHaveLength(1);
});

test.each([
  ["server_error", 500],
  ["unauthorized", 401],
  ["missing_field", 422],
])("mode %s answers %i and saves nothing", async (mode, status) => {
  const key = newEventId();
  expect((await putMode(mode)).ok).toBe(true);

  expect((await sendBooking(key)).status).toBe(status);
  expect(await crmBookings(key)).toEqual([]);
});

test("mode timeout answers later than CRM_TIMEOUT_MS and saves nothing", async () => {
  vi.stubEnv("CRM_TIMEOUT_MS", "200");
  const key = newEventId();
  await putMode("timeout");

  const start = performance.now();
  await sendBooking(key);

  expect(performance.now() - start).toBeGreaterThan(200);
  expect(await crmBookings(key)).toEqual([]);
});

test("mode success saves bookings again after a failure mode", async () => {
  const key = newEventId();
  await putMode("server_error");
  await putMode("success");

  expect((await sendBooking(key)).ok).toBe(true);
  expect(await crmBookings(key)).toHaveLength(1);
});

test("an unknown mode gets a 400 and changes nothing", async () => {
  await putMode("unauthorized");

  expect((await putMode("explode")).status).toBe(400);
  expect((await sendBooking(newEventId())).status).toBe(401);
});
