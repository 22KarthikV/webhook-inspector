"use client";

/** Will send the event again and say what happened. Switched off until Phase 2. */
export function SendAgainButton({ eventId }: { eventId: string }) {
  const noteId = `send-again-note-${eventId}`;

  return (
    <div className="send-again">
      <button type="button" disabled aria-describedby={noteId}>
        Send again
      </button>
      <p id={noteId}>
        Not available yet. Sending arrives in the next phase of this project.
      </p>
    </div>
  );
}
