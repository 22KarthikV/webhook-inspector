import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { POST as mockCrm } from "@/app/api/mock-crm/route";
import { POST as webhook } from "@/app/api/webhooks/route";
import type { CrmMode, ErrorCode, EventStatus } from "@/lib/types";

/** The tests' own connection, separate from the app's, so it only sees committed rows. */
export const db = new Pool({ connectionString: process.env.DATABASE_URL });

// ---------- Test data ----------

const usedIds: string[] = [];

/** A fresh event ID. cleanUp deletes everything stored under it. */
export function newEventId(): string {
  const id = `test_${randomUUID()}`;
  usedIds.push(id);
  return id;
}

export const EMAIL = "robin.sample@example.com";

export function bookingBody(changes: object = {}): string {
  return JSON.stringify({
    bookingId: "bk_test",
    customerName: "Robin Sample",
    customerEmail: EMAIL,
    service: "Haircut",
    startsAt: "2030-01-15T10:00:00Z",
    ...changes,
  });
}

export async function insertEvent(
  body: string | Buffer = bookingBody(),
  status: EventStatus = "pending",
): Promise<string> {
  const id = newEventId();
  await db.query(
    "INSERT INTO events (id, raw_body, status) VALUES ($1, $2, $3)",
    [id, Buffer.from(body), status],
  );
  return id;
}

/** errorCode null means the attempt succeeded. */
export async function insertAttempt(
  eventId: string,
  errorCode: ErrorCode | null,
  attemptedAt: string,
): Promise<void> {
  await db.query(
    "INSERT INTO attempts (event_id, result, error_code, attempted_at) VALUES ($1, $2, $3, $4)",
    [eventId, errorCode ? "failed" : "succeeded", errorCode, attemptedAt],
  );
}

export async function cleanUp(): Promise<void> {
  await setCrmMode("success");
  const ids = usedIds.splice(0);
  await db.query("DELETE FROM attempts WHERE event_id = ANY($1)", [ids]);
  await db.query("DELETE FROM events WHERE id = ANY($1)", [ids]);
  await db.query(
    "DELETE FROM mock_crm_bookings WHERE idempotency_key = ANY($1)",
    [ids],
  );
}

// ---------- Reading what was stored ----------

export async function storedEvents(
  id: string,
): Promise<{ raw_body: Buffer; status: EventStatus }[]> {
  const { rows } = await db.query(
    "SELECT raw_body, status FROM events WHERE id = $1",
    [id],
  );
  return rows;
}

export async function storedAttempts(
  id: string,
): Promise<{ result: string; error_code: ErrorCode | null }[]> {
  const { rows } = await db.query(
    "SELECT result, error_code FROM attempts WHERE event_id = $1 ORDER BY id",
    [id],
  );
  return rows;
}

export async function crmBookings(id: string): Promise<unknown[]> {
  const { rows } = await db.query(
    "SELECT booking FROM mock_crm_bookings WHERE idempotency_key = $1",
    [id],
  );
  return rows.map((row) => row.booking);
}

/**
 * Runs the action and returns the rejections saved meanwhile. A rejection does not say who
 * sent it, so we delete it only if it is the only one. Then it must be ours.
 */
export async function rejectionsDuring(
  action: () => Promise<unknown>,
): Promise<{ id: number; rejected_at: Date; reason: string }[]> {
  const before = await db.query(
    "SELECT coalesce(max(id), 0) AS id FROM rejections",
  );
  await action();
  const { rows } = await db.query("SELECT * FROM rejections WHERE id > $1", [
    before.rows[0].id,
  ]);
  if (rows.length === 1) {
    await db.query("DELETE FROM rejections WHERE id = $1", [rows[0].id]);
  }
  return rows;
}

// ---------- The password ----------

/** The header a browser sends after someone types a password. */
export function basicAuth(password: string, user = "support"): string {
  return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

// ---------- Sending webhooks ----------

/** Written here, not taken from the app, so that a wrong createSignature is caught. */
export function sign(
  secret: string,
  id: string,
  timestamp: string,
  body: string | Buffer,
): string {
  return createHmac("sha256", secret)
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest("hex");
}

/** Sends a correctly signed webhook. Pass headers to replace the correct ones. */
export function sendWebhook(
  id: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): Promise<Response> {
  const timestamp =
    headers["x-event-timestamp"] ?? String(Math.floor(Date.now() / 1000));
  return webhook(
    new Request("http://localhost/api/webhooks", {
      method: "POST",
      headers: {
        "x-event-id": id,
        "x-event-timestamp": timestamp,
        "x-event-signature": sign(
          process.env.WEBHOOK_SECRET ?? "",
          id,
          timestamp,
          body,
        ),
        ...headers,
      },
      body: new Uint8Array(Buffer.from(body)),
    }),
  );
}

// ---------- The CRM ----------

export async function setCrmMode(mode: CrmMode): Promise<void> {
  await db.query("UPDATE mock_crm_settings SET mode = $1", [mode]);
}

export type FakeCrm = {
  url: string;
  /** Every request that arrived. */
  received: { key: string | undefined; body: string }[];
  /** Runs when a request arrives. Return a Response to answer instead of the mock CRM. */
  onRequest: () => Promise<Response | void>;
  close: () => Promise<void>;
};

/** A real HTTP server that records each request and passes it to the mock CRM route. */
export async function startFakeCrm(): Promise<FakeCrm> {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const key = req.headers["idempotency-key"] as string | undefined;
    crm.received.push({ key, body });
    try {
      const answer =
        (await crm.onRequest()) ??
        (await mockCrm(
          new Request(crm.url, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body,
          }),
        ));
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      res.end(await answer.text());
    } catch (error) {
      // Like Next.js: an exception in a route is logged and becomes a 500.
      console.error(error);
      res.writeHead(500).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const crm: FakeCrm = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    received: [],
    onRequest: async () => {},
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
  return crm;
}

/** Makes the CRM keep every request waiting until the returned function is called. */
export function holdCrm(crm: FakeCrm): () => void {
  const { promise, resolve } = Promise.withResolvers<void>();
  crm.onRequest = () => promise;
  return resolve;
}

export function wait(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
