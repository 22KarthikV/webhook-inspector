import { processEvent, recordRejection, storeEvent } from "@/lib/events";
import { verifySignature } from "@/lib/signature";
import {
  HEADER_EVENT_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from "@/lib/types";

/** Checks the signature, stores the event, processes it, then answers. */
export async function POST(request: Request): Promise<Response> {
  // The signature covers the exact bytes, so read them before anything parses them.
  const rawBody = Buffer.from(await request.arrayBuffer());

  // With an empty secret anyone could sign, so refuse to work instead of accepting.
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    console.error("WEBHOOK_SECRET is not set");
    return Response.json({ error: "Server error" }, { status: 500 });
  }

  const headers = {
    eventId: request.headers.get(HEADER_EVENT_ID),
    timestamp: request.headers.get(HEADER_TIMESTAMP),
    signature: request.headers.get(HEADER_SIGNATURE),
  };
  const check = verifySignature(headers, rawBody, secret, new Date());
  if (!check.ok) {
    try {
      await recordRejection(check.reason);
    } catch (error) {
      // The request is refused either way, even if we cannot write that down.
      logError("A refused webhook could not be recorded", error);
    }
    return Response.json({ error: check.reason }, { status: 401 });
  }
  return storeAndProcess(check.eventId, rawBody);
}

async function storeAndProcess(
  eventId: string,
  rawBody: Buffer,
): Promise<Response> {
  let isNew: boolean;
  try {
    ({ isNew } = await storeEvent(eventId, rawBody));
  } catch (error) {
    // We do not have the event, so answer 500 to make the sender try again.
    logError(`Event ${eventId} could not be stored`, error);
    return Response.json({ error: "Server error" }, { status: 500 });
  }

  if (isNew) {
    try {
      await processEvent(eventId);
    } catch (error) {
      // The event is safe in the database and can be sent again, so still answer 200.
      logError(`Event ${eventId} could not be processed`, error);
    }
  }
  return Response.json({ received: true, duplicate: !isNew });
}

/** Logs only the message, because a full database error can include stored data. */
function logError(what: string, error: unknown): void {
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`${what}: ${message}`);
}
