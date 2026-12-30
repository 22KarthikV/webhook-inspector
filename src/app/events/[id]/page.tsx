import { SendAgainButton } from "./send-again-button";

/** Will show one event: its payload beside the reason it failed. */
export default async function EventDetailPage({
  params,
}: PageProps<"/events/[id]">) {
  const { id } = await params;

  return (
    <main>
      <h1>Event {id}</h1>
      <p>Not implemented yet.</p>
      <SendAgainButton eventId={id} />
    </main>
  );
}
