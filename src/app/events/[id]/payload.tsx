/** Returns the text with tidy line breaks, or null if it is not valid JSON. */
function formatJson(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

/** Shows what the booking platform sent. React prints it as text, never as HTML. */
export function Payload({ rawBody }: { rawBody: string }) {
  const formatted = formatJson(rawBody);

  return (
    <section className="panel">
      <h2>Booking data we received</h2>
      {formatted === null && (
        <p>This text could not be read. It is shown exactly as it arrived.</p>
      )}
      <pre>{formatted ?? rawBody}</pre>
    </section>
  );
}
