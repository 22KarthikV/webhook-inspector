// TEMPORARY: invented data so the pages can be built before the database is ready.
// Removed in Phase 2. The functions have the same names and types as the real ones
// in src/lib/events.ts and src/lib/reasons.ts, so only the imports need to change.
import type {
  ErrorCode,
  EventDetail,
  EventSummary,
  Explanation,
} from "@/lib/types";

const explanations: Record<ErrorCode, Explanation> = {
  invalid_json: {
    title: "The booking could not be read",
    whatHappened:
      "The booking platform sent text that is broken or incomplete, so we could not read the booking. Nothing was sent to the CRM.",
    whatToDo:
      "Sending it again will not help, because the text itself is broken. Ask the team that runs the booking platform to send this booking as a new event.",
  },
  crm_timeout: {
    title: "The CRM took too long to answer",
    whatHappened:
      "We sent the booking, but the CRM did not answer in time. We cannot tell whether it saved the booking.",
    whatToDo:
      "Wait a few minutes, then send it again. This is safe: the CRM recognises a booking it already has and will not save it twice.",
  },
  crm_server_error: {
    title: "The CRM had a problem of its own",
    whatHappened:
      "The CRM received the booking but reported a fault on its side. Nothing suggests that the booking is wrong.",
    whatToDo:
      "Wait a few minutes, then send it again. If it keeps failing, tell the team that runs the CRM.",
  },
  crm_unauthorized: {
    title: "The CRM did not accept our login",
    whatHappened:
      "The CRM refused the booking because it did not accept the login details this app uses. Other bookings may fail for the same reason.",
    whatToDo:
      "Ask the team that runs the CRM to check the login details for this app. Send the booking again once they have fixed it.",
  },
  crm_missing_field: {
    title: "The booking is missing a detail the CRM needs",
    whatHappened:
      "The CRM refused the booking because a required detail, such as the customer's email, is missing.",
    whatToDo:
      "Look for an empty or missing detail in the booking data on this page. Ask the team that runs the booking platform to correct it and send a new event. Sending this one again unchanged will fail the same way.",
  },
  crm_unknown_error: {
    title: "The CRM could not be reached or gave an unexpected answer",
    whatHappened:
      "We tried to send the booking, but either we could not connect to the CRM or it gave an answer we do not recognise.",
    whatToDo:
      "Wait a few minutes, then send it again. If it keeps failing, give the event ID on this page to your technical team.",
  },
};

function bookingBody(
  bookingId: string,
  customerName: string,
  customerEmail: string,
  service: string,
  startsAt: string,
): string {
  return JSON.stringify({
    bookingId,
    customerName,
    customerEmail,
    service,
    startsAt,
  });
}

/** Newest first. */
const sampleEvents: (EventDetail & { maskedEmail: string | null })[] = [
  {
    id: "evt_sample_009",
    status: "pending",
    receivedAt: new Date("2026-12-30T14:05:00Z"),
    maskedEmail: "m***@example.com",
    rawBody: bookingBody(
      "bk_1009",
      "Mira Oakfield",
      "mira@example.com",
      "Haircut",
      "2027-01-08T10:00:00Z",
    ),
    attempts: [],
  },
  {
    id: "evt_sample_008",
    status: "failed",
    receivedAt: new Date("2026-12-30T13:40:00Z"),
    maskedEmail: "t***@example.com",
    rawBody: bookingBody(
      "bk_1008",
      "Tobin Marsh",
      "tobin@example.com",
      "Dental check-up",
      "2027-01-11T09:30:00Z",
    ),
    attempts: [
      {
        id: 9,
        attemptedAt: new Date("2026-12-30T13:40:05Z"),
        result: "failed",
        errorCode: "crm_timeout",
      },
    ],
  },
  {
    // Failed twice, then succeeded.
    id: "evt_sample_007",
    status: "succeeded",
    receivedAt: new Date("2026-12-30T11:15:00Z"),
    maskedEmail: "s***@example.com",
    rawBody: bookingBody(
      "bk_1007",
      "Sana Wickes",
      "sana@example.com",
      "Yoga class",
      "2027-01-05T18:00:00Z",
    ),
    attempts: [
      {
        id: 8,
        attemptedAt: new Date("2026-12-30T11:52:00Z"),
        result: "succeeded",
        errorCode: null,
      },
      {
        id: 7,
        attemptedAt: new Date("2026-12-30T11:31:00Z"),
        result: "failed",
        errorCode: "crm_server_error",
      },
      {
        id: 6,
        attemptedAt: new Date("2026-12-30T11:15:05Z"),
        result: "failed",
        errorCode: "crm_timeout",
      },
    ],
  },
  {
    // The body is cut off, and the ID is long to test narrow screens.
    id: "evt_sample_006_c41f7a90b2de4c6fa85e13d7709b6e2f_c41f7a90b2de4c6fa85e13d7709b6e2f",
    status: "failed",
    receivedAt: new Date("2026-12-29T16:20:00Z"),
    maskedEmail: null,
    rawBody:
      '{"bookingId":"bk_1006","customerName":"Joren Pell","service":"Massage <b>60 min</b>","startsAt":"2027-01-0',
    attempts: [
      {
        id: 5,
        attemptedAt: new Date("2026-12-29T16:20:00Z"),
        result: "failed",
        errorCode: "invalid_json",
      },
    ],
  },
  {
    id: "evt_sample_005",
    status: "failed",
    receivedAt: new Date("2026-12-29T12:02:00Z"),
    maskedEmail: "l***@example.com",
    rawBody: bookingBody(
      "bk_1005",
      "Lena Thorne",
      "lena@example.com",
      "Eye test",
      "2027-01-12T15:15:00Z",
    ),
    attempts: [
      {
        id: 4,
        attemptedAt: new Date("2026-12-29T12:02:01Z"),
        result: "failed",
        errorCode: "crm_server_error",
      },
    ],
  },
  {
    id: "evt_sample_004",
    status: "failed",
    receivedAt: new Date("2026-12-29T09:48:00Z"),
    maskedEmail: "o***@example.com",
    rawBody: bookingBody(
      "bk_1004",
      "Osric Vane",
      "osric@example.com",
      "Guitar lesson",
      "2027-01-06T17:00:00Z",
    ),
    attempts: [
      {
        id: 3,
        attemptedAt: new Date("2026-12-29T09:48:01Z"),
        result: "failed",
        errorCode: "crm_unauthorized",
      },
    ],
  },
  {
    id: "evt_sample_003",
    status: "failed",
    receivedAt: new Date("2026-12-28T17:33:00Z"),
    maskedEmail: null,
    rawBody: bookingBody(
      "bk_1003",
      "Petra Lindqvale",
      "",
      "Physiotherapy",
      "2027-01-07T08:45:00Z",
    ),
    attempts: [
      {
        id: 2,
        attemptedAt: new Date("2026-12-28T17:33:01Z"),
        result: "failed",
        errorCode: "crm_missing_field",
      },
    ],
  },
  {
    id: "evt_sample_002",
    status: "failed",
    receivedAt: new Date("2026-12-28T10:10:00Z"),
    maskedEmail: "d***@example.com",
    rawBody: bookingBody(
      "bk_1002",
      "Dario Fenn",
      "dario@example.com",
      "Dog grooming",
      "2027-01-04T13:00:00Z",
    ),
    attempts: [
      {
        id: 1,
        attemptedAt: new Date("2026-12-28T10:10:01Z"),
        result: "failed",
        errorCode: "crm_unknown_error",
      },
    ],
  },
];

export async function listEvents(): Promise<EventSummary[]> {
  return sampleEvents.map((event) => ({
    id: event.id,
    status: event.status,
    receivedAt: event.receivedAt,
    maskedEmail: event.maskedEmail,
    lastErrorCode: event.attempts[0]?.errorCode ?? null,
  }));
}

export async function getEvent(eventId: string): Promise<EventDetail | null> {
  return sampleEvents.find((event) => event.id === eventId) ?? null;
}

export function explainError(code: ErrorCode): Explanation {
  return explanations[code];
}
