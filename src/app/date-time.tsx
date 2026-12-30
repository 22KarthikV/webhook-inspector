// The time zone is fixed so that everyone sees the same time.
const formatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/** Shows a date such as "30 Dec 2026, 14:05 UTC". */
export function DateTime({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()}>{formatter.format(date)} UTC</time>
  );
}
