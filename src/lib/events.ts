import type {
  EventDetail,
  EventSummary,
  ProcessOutcome,
  RejectionReason,
} from "./types.ts";

/** Will save a verified event as "pending". isNew is false if we already had its ID. */
export async function storeEvent(
  eventId: string,
  rawBody: Buffer,
): Promise<{ isNew: boolean }> {
  throw new Error("Not implemented: storeEvent");
}

/** Will save the time and reason of a refused webhook, and nothing else. */
export async function recordRejection(reason: RejectionReason): Promise<void> {
  throw new Error("Not implemented: recordRejection");
}

/** Will lock the event, send its booking to the CRM once and save the attempt. */
export async function processEvent(eventId: string): Promise<ProcessOutcome> {
  throw new Error("Not implemented: processEvent");
}

/** Will send an event again safely, using the same steps as processEvent. */
export async function resendEvent(eventId: string): Promise<ProcessOutcome> {
  throw new Error("Not implemented: resendEvent");
}

/** Will return all events, newest first, with emails masked. */
export async function listEvents(): Promise<EventSummary[]> {
  throw new Error("Not implemented: listEvents");
}

/** Will return one event with its body and attempts, or null if there is none. */
export async function getEvent(eventId: string): Promise<EventDetail | null> {
  throw new Error("Not implemented: getEvent");
}
