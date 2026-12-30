import Link from "next/link";

/** Shown for an unknown event ID or any other unknown address. */
export default function NotFound() {
  return (
    <main>
      <h1>We could not find that</h1>
      <p>
        There is no event or page at this address. The link may be incomplete or
        mistyped.
      </p>
      <p>
        <Link href="/">See all events</Link>
      </p>
    </main>
  );
}
