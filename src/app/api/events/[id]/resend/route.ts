import { processEvent } from "@/lib/events";
import type { ProcessOutcome } from "@/lib/types";

/** Sends one stored event to the CRM again and says what happened. */
export async function POST(
  request: Request,
  context: RouteContext<"/api/events/[id]/resend">,
): Promise<Response> {
  const { id } = await context.params;
  try {
    const outcome = await processEvent(id);
    return Response.json(outcome, { status: statusFor(outcome) });
  } catch (error) {
    // Only the message, because a full database error can include stored data.
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("An event could not be sent again:", message);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

function statusFor({ outcome }: ProcessOutcome): number {
  if (outcome === "not_found") return 404;
  if (outcome === "in_progress") return 409;
  // "failed" is also 200: this request worked, and its answer is that the CRM refused.
  return 200;
}
