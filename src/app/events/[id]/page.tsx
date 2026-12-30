import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DateTime } from "@/app/date-time";
import { explainError, getEvent } from "@/app/sample-data";
import { StatusLabel } from "@/app/status-label";
import type { EventDetail, Explanation } from "@/lib/types";
import { Payload } from "./payload";
import { SendAgainButton } from "./send-again-button";

export const metadata: Metadata = {
  title: "Event details | Webhook Inspector",
};

/** Explains the event's status, using the latest attempt if it failed. */
function explainEvent(event: EventDetail): Explanation {
  if (event.status === "succeeded") {
    return {
      title: "The booking was delivered",
      whatHappened: "The CRM received this booking and accepted it.",
      whatToDo: "Nothing. There is no need to send it again.",
    };
  }
  if (event.status === "pending") {
    return {
      title: "The booking has not been processed yet",
      whatHappened:
        "We received and saved this booking, but have no result from the CRM yet.",
      whatToDo:
        "Wait a minute and reload this page. If nothing changes, the booking can be sent from here.",
    };
  }
  return explainError(event.attempts[0]?.errorCode ?? "crm_unknown_error");
}

/** One event: the reason it failed beside its payload, then every attempt. */
export default async function EventDetailPage({
  params,
}: PageProps<"/events/[id]">) {
  const { id } = await params;
  const event = await getEvent(id);
  if (!event) notFound();

  const explanation = explainEvent(event);

  return (
    <main>
      <p>
        <Link href="/">Back to all events</Link>
      </p>
      <h1>Event {event.id}</h1>
      <p>
        <StatusLabel status={event.status} /> Arrived{" "}
        <DateTime date={event.receivedAt} />
      </p>

      <div className="columns">
        <section className="panel">
          <h2>
            {event.status === "failed" ? "Why it failed" : "What this means"}
          </h2>
          <p className="reason">{explanation.title}</p>
          <h3>What happened</h3>
          <p>{explanation.whatHappened}</p>
          <h3>What to do</h3>
          <p>{explanation.whatToDo}</p>
          {event.status !== "succeeded" && (
            <SendAgainButton eventId={event.id} />
          )}
        </section>

        <Payload rawBody={event.rawBody} />
      </div>

      <section>
        <h2>Attempts to deliver it</h2>
        {event.attempts.length === 0 ? (
          <p>No attempts yet.</p>
        ) : (
          <>
            <p>Newest first.</p>
            <ul>
              {event.attempts.map((attempt) => (
                <li key={attempt.id}>
                  <DateTime date={attempt.attemptedAt} />:{" "}
                  {attempt.errorCode
                    ? `Failed. ${explainError(attempt.errorCode).title}.`
                    : "Delivered."}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
