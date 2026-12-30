import type { EventStatus } from "@/lib/types";

const words: Record<EventStatus, string> = {
  pending: "Not processed yet",
  succeeded: "Delivered",
  failed: "Failed",
};

/** Shows a status in words. The colour is only an extra. */
export function StatusLabel({ status }: { status: EventStatus }) {
  return <span className={`status status-${status}`}>{words[status]}</span>;
}
