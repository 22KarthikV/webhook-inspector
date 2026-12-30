import pg from "pg";
import { pool, sendPool } from "./db.ts";
import { maskEmail } from "./mask.ts";
import { HEADER_IDEMPOTENCY_KEY } from "./types.ts";
import type {
  Attempt,
  ErrorCode,
  EventDetail,
  EventStatus,
  EventSummary,
  ProcessOutcome,
  RejectionReason,
} from "./types.ts";

/** Saves a verified event as "pending". isNew is false if we already had its ID. */
export async function storeEvent(
  eventId: string,
  rawBody: Buffer,
): Promise<{ isNew: boolean }> {
  // The primary key decides, so two copies arriving at the same moment cannot both be new.
  const result = await pool.query(
    "INSERT INTO events (id, raw_body) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
    [eventId, rawBody],
  );
  return { isNew: result.rowCount === 1 };
}

/** Saves the time and reason of a refused webhook, and nothing else. */
export async function recordRejection(reason: RejectionReason): Promise<void> {
  await pool.query("INSERT INTO rejections (reason) VALUES ($1)", [reason]);
}

/** Locks the event, sends its booking to the CRM once and saves the attempt. */
export async function processEvent(eventId: string): Promise<ProcessOutcome> {
  // The row lock belongs to the transaction, so everything must use this one connection.
  const client = await sendPool.connect();
  try {
    await client.query("BEGIN");
    const outcome = await processInTransaction(client, eventId);
    await client.query("COMMIT");
    return outcome;
  } catch (error) {
    // If the connection broke, ROLLBACK fails too, but PostgreSQL has then already undone
    // the work. We ignore that second error so that it does not replace the first one.
    await client.query("ROLLBACK").catch(() => {});
    if (isLockedByOther(error)) return { outcome: "in_progress" };
    throw error;
  } finally {
    client.release();
  }
}

async function processInTransaction(
  client: pg.PoolClient,
  eventId: string,
): Promise<ProcessOutcome> {
  // NOWAIT: if someone else is sending this event, fail at once instead of waiting.
  const found = await client.query<{ status: EventStatus; raw_body: Buffer }>(
    "SELECT status, raw_body FROM events WHERE id = $1 FOR UPDATE NOWAIT",
    [eventId],
  );
  const event = found.rows[0];
  if (!event) return { outcome: "not_found" };
  if (event.status === "succeeded") return { outcome: "already_succeeded" };

  const body = readJson(event.raw_body);
  const errorCode = body ? await sendToCrm(eventId, body.text) : "invalid_json";
  await saveAttempt(client, eventId, errorCode);

  const email = body && maskedEmailOf(body.value);
  console.log(
    `Event ${eventId}: ${errorCode ?? "succeeded"}${email ? ` (${email})` : ""}`,
  );
  return errorCode
    ? { outcome: "failed", errorCode }
    : { outcome: "succeeded" };
}

/** Sends one booking. Returns null if the CRM accepted it, or why it failed. */
async function sendToCrm(
  eventId: string,
  json: string,
): Promise<ErrorCode | null> {
  const url = process.env.CRM_URL;
  if (!url) throw new Error("CRM_URL is not set");

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HEADER_IDEMPOTENCY_KEY]: eventId,
      },
      body: json,
      // Following a redirect could end on a page that answers 200 without saving anything.
      redirect: "manual",
      signal: AbortSignal.timeout(crmTimeoutMs()),
    });
    // We only need the status. Dropping the body frees the network connection.
    await response.body?.cancel();
    return errorCodeForStatus(response.status);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return timedOut ? "crm_timeout" : "crm_unknown_error";
  }
}

function errorCodeForStatus(status: number): ErrorCode | null {
  if (status >= 200 && status < 300) return null;
  if (status === 500) return "crm_server_error";
  if (status === 401) return "crm_unauthorized";
  if (status === 422) return "crm_missing_field";
  return "crm_unknown_error";
}

async function saveAttempt(
  client: pg.PoolClient,
  eventId: string,
  errorCode: ErrorCode | null,
): Promise<void> {
  const result: Attempt["result"] = errorCode ? "failed" : "succeeded";
  await client.query(
    "INSERT INTO attempts (event_id, result, error_code) VALUES ($1, $2, $3)",
    [eventId, result, errorCode],
  );
  await client.query("UPDATE events SET status = $2 WHERE id = $1", [
    eventId,
    result,
  ]);
}

/** How long we wait for the CRM. Read on each call, because tests change it. */
export function crmTimeoutMs(): number {
  return Number(process.env.CRM_TIMEOUT_MS) || 2000;
}

function isLockedByOther(error: unknown): boolean {
  // 55P03 is PostgreSQL's code for "lock not available".
  return error instanceof pg.DatabaseError && error.code === "55P03";
}

/** Returns the body as text and as a parsed value, or null if it is not valid JSON. */
function readJson(rawBody: Buffer): { text: string; value: unknown } | null {
  try {
    // "fatal" refuses broken UTF-8. Otherwise we would send the CRM altered text.
    const text = new TextDecoder("utf-8", { fatal: true }).decode(rawBody);
    return { text, value: JSON.parse(text) };
  } catch {
    return null;
  }
}

/** The signature proves who sent the body, not what is in it, so we check each step. */
function maskedEmailOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  if (!("customerEmail" in body)) return null;
  const email = body.customerEmail;
  return typeof email === "string" ? maskEmail(email) : null;
}

/** Will send an event again safely, using the same steps as processEvent. */
export async function resendEvent(eventId: string): Promise<ProcessOutcome> {
  throw new Error("Not implemented: resendEvent");
}

/** Returns all events, newest first, with emails masked. */
export async function listEvents(): Promise<EventSummary[]> {
  // The LATERAL part finds the latest attempt of each event, inside the same query.
  const result = await pool.query<{
    id: string;
    status: EventStatus;
    received_at: Date;
    raw_body: Buffer;
    error_code: ErrorCode | null;
  }>(
    `SELECT events.id, status, received_at, raw_body, latest.error_code
     FROM events
     LEFT JOIN LATERAL (
       SELECT error_code FROM attempts
       WHERE event_id = events.id
       ORDER BY attempts.id DESC
       LIMIT 1
     ) AS latest ON TRUE
     ORDER BY received_at DESC, events.id`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    status: row.status,
    receivedAt: row.received_at,
    maskedEmail: maskedEmailOf(readJson(row.raw_body)?.value),
    lastErrorCode: row.error_code,
  }));
}

/** Returns one event with its body and attempts, or null if there is none. */
export async function getEvent(eventId: string): Promise<EventDetail | null> {
  const events = await pool.query<{
    id: string;
    status: EventStatus;
    received_at: Date;
    raw_body: Buffer;
  }>("SELECT id, status, received_at, raw_body FROM events WHERE id = $1", [
    eventId,
  ]);
  const event = events.rows[0];
  if (!event) return null;

  const attempts = await pool.query<Attempt>(
    `SELECT id, attempted_at AS "attemptedAt", result, error_code AS "errorCode"
     FROM attempts WHERE event_id = $1 ORDER BY id DESC`,
    [eventId],
  );
  return {
    id: event.id,
    status: event.status,
    receivedAt: event.received_at,
    rawBody: event.raw_body.toString("utf8"),
    attempts: attempts.rows,
  };
}
