"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { ProcessOutcome } from "@/lib/types";

const messages: Record<ProcessOutcome["outcome"], string> = {
  succeeded: "Delivered. The CRM has the booking.",
  failed: "It was not delivered. The reason on this page is up to date.",
  already_succeeded: "This booking was already delivered. Nothing was sent.",
  in_progress:
    "Someone else was already sending this booking, so we did not send it too. Wait a moment, then reload this page to see the result.",
  not_found: "We could not find this event any more. Nothing was sent.",
};
const notLoggedIn =
  "You are not logged in, so nothing was sent. Reload this page and enter the password.";
const unknownResult =
  "Something went wrong, and we do not know whether the booking arrived. It is safe to send it again: the CRM will not save it twice.";

/** Asks the server to send the event. Returns null if we got no clear answer. */
async function resend(
  eventId: string,
): Promise<ProcessOutcome["outcome"] | "not_logged_in" | null> {
  try {
    const response = await fetch(`/api/events/${eventId}/resend`, {
      method: "POST",
    });
    if (response.status === 401) return "not_logged_in";
    const answer: { outcome?: ProcessOutcome["outcome"] } =
      await response.json();
    return answer.outcome ?? null; // a 500 has no outcome
  } catch {
    return null; // the connection was lost, or the answer was not JSON
  }
}

/** The "Send again" button and the message that says what happened. */
export function SendAgainButton({
  eventId,
  canSend,
}: {
  eventId: string;
  canSend: boolean;
}) {
  const router = useRouter();
  const messageRef = useRef<HTMLParagraphElement>(null);
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();

  async function handleClick() {
    // The button is about to be disabled, and may disappear. Without this,
    // people who use a keyboard would lose their place on the page.
    messageRef.current?.focus();
    setIsSending(true);
    setMessage("Sending…");

    const outcome = await resend(eventId);
    setIsSending(false);

    if (outcome === null) {
      setMessage(unknownResult);
    } else if (outcome === "not_logged_in") {
      setMessage(notLoggedIn);
    } else {
      setMessage(messages[outcome]);
    }

    // Read the page's data again. This component keeps its message. After the other answers
    // we do not refresh, because an error page could replace the message.
    if (
      outcome === "succeeded" ||
      outcome === "failed" ||
      outcome === "already_succeeded" ||
      outcome === "in_progress"
    ) {
      startRefresh(() => router.refresh());
    }
  }

  return (
    <div>
      {/* Screen readers announce changes only if this is on the page from the start. */}
      <p role="status" tabIndex={-1} ref={messageRef} className="send-message">
        {message}
      </p>
      {canSend && (
        <button
          type="button"
          onClick={handleClick}
          disabled={isSending || isRefreshing}
        >
          Send again
        </button>
      )}
    </div>
  );
}
