import Link from "next/link";
import { connection } from "next/server";
import { listEvents } from "@/lib/events";
import { explainError } from "@/lib/reasons";
import { DateTime } from "./date-time";
import { StatusLabel } from "./status-label";

/** The list of events, newest first. */
export default async function EventListPage() {
  // Wait for a visitor. Otherwise Next.js would read the list once, during the build.
  await connection();
  const events = await listEvents();

  return (
    <main>
      <h1>Events</h1>
      <p>
        Each event is a booking sent to the CRM, the system that keeps customer
        records. Newest first.
      </p>

      {events.length === 0 ? (
        <p className="panel">
          No events yet. When the booking platform sends a booking, it will
          appear here with its status.
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Customer</th>
              <th scope="col">Arrived</th>
              <th scope="col">Status</th>
              <th scope="col">Why it failed</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                {/* data-label is shown by the CSS on narrow screens. */}
                <td data-label="Customer">
                  {event.maskedEmail ?? "No email found"}
                </td>
                <td data-label="Arrived">
                  <DateTime date={event.receivedAt} />
                </td>
                <td data-label="Status">
                  <StatusLabel status={event.status} />
                </td>
                <td data-label="Why it failed">
                  {event.status === "failed" && event.lastErrorCode
                    ? explainError(event.lastErrorCode).title
                    : "–"}
                </td>
                <td data-label="Details">
                  <Link href={`/events/${event.id}`}>
                    View event {event.id}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
