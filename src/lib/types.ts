// Shared types. Only the orchestrator changes this file.
// The lists below must match the CHECK constraints in db/migrations/001_initial.sql.

// ---------- Receiving ----------

/** The headers every webhook must carry. */
export const HEADER_EVENT_ID = "x-event-id";
/** Unix time in seconds. */
export const HEADER_TIMESTAMP = "x-event-timestamp";
/** HMAC SHA-256 as lowercase hex. */
export const HEADER_SIGNATURE = "x-event-signature";

/** Header values as they arrived. null means the header was missing. */
export type WebhookHeaders = {
  eventId: string | null;
  timestamp: string | null;
  signature: string | null;
};

/** Why a webhook was refused with a 401. */
export type RejectionReason =
  | "bad_headers" // a header is missing or has the wrong format
  | "timestamp_out_of_range" // more than 5 minutes old or in the future
  | "signature_mismatch";

export type SignatureCheck =
  { ok: true; eventId: string } | { ok: false; reason: RejectionReason };

// ---------- Events and attempts ----------

/** "pending" is shown to users as "Not processed yet". */
export const EVENT_STATUSES = ["pending", "succeeded", "failed"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Why an attempt failed. reasons.ts turns each code into plain words. */
export const ERROR_CODES = [
  "invalid_json", // the body could not be read, so nothing was sent to the CRM
  "crm_timeout",
  "crm_server_error", // the CRM answered 500
  "crm_unauthorized", // the CRM answered 401
  "crm_missing_field", // the CRM answered 422
  "crm_unknown_error", // could not connect, or any other answer
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The booking a webhook carries in its JSON body. */
export type Booking = {
  bookingId: string;
  customerName: string;
  customerEmail: string;
  service: string;
  /** ISO 8601 date and time. */
  startsAt: string;
};

/** One try at processing an event. errorCode is null when it succeeded. */
export type Attempt = {
  id: number;
  attemptedAt: Date;
  result: "succeeded" | "failed";
  errorCode: ErrorCode | null;
};

/** One row in the event list. */
export type EventSummary = {
  id: string;
  status: EventStatus;
  receivedAt: Date;
  /** Already masked. null if the body has no readable email. */
  maskedEmail: string | null;
  /** Error code of the latest attempt, or null. */
  lastErrorCode: ErrorCode | null;
};

/** Everything the event page shows. */
export type EventDetail = {
  id: string;
  status: EventStatus;
  receivedAt: Date;
  /** The body as text, exactly as received. It may not be valid JSON. */
  rawBody: string;
  /** Newest first. */
  attempts: Attempt[];
};

/** What happened when we tried to process an event, the first time or again. */
export type ProcessOutcome =
  | { outcome: "succeeded" }
  | { outcome: "failed"; errorCode: ErrorCode }
  | { outcome: "already_succeeded" } // nothing was sent
  | { outcome: "in_progress" } // someone else is sending it right now
  | { outcome: "not_found" };

// ---------- Plain words ----------

/** A failure explained for someone who does not write code. */
export type Explanation = {
  title: string;
  whatHappened: string;
  whatToDo: string;
};

// ---------- Mock CRM ----------

/** Sent to the CRM with the event ID, so it can spot a booking it already has. */
export const HEADER_IDEMPOTENCY_KEY = "idempotency-key";

/** What the mock CRM has been told to do with the next requests. */
export const CRM_MODES = [
  "success",
  "timeout",
  "server_error",
  "unauthorized",
  "missing_field",
] as const;
export type CrmMode = (typeof CRM_MODES)[number];
