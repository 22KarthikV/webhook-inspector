"use client"; // Next.js requires error pages to be client components.

/** Shown when a page breaks. retry() asks the server for the page again. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main>
      <h1>This page could not be shown</h1>
      <p role="alert">
        Something went wrong on our side. Try again. If it keeps happening, tell
        your technical team.
      </p>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
    </main>
  );
}
