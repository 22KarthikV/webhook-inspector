import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";
import { crmTimeoutMs } from "@/lib/events";
import { CRM_MODES, HEADER_IDEMPOTENCY_KEY } from "@/lib/types";
import type { CrmMode } from "@/lib/types";

// The mock CRM has its own connections. processEvent keeps one of the app's connections busy
// while it waits for this route. If we shared them, many sends at once could use them all,
// and each send would wait for an answer that could never come.
const crmPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});
// Without a listener, a dropped idle connection would stop the whole app.
crmPool.on("error", (error) => {
  console.error("Mock CRM database connection lost:", error.message);
});

/** Acts as the customer's CRM: saves the booking once, or fails as told. */
export async function POST(request: Request): Promise<Response> {
  const mode = await readMode();
  switch (mode) {
    case "success":
      return saveBooking(request);
    case "timeout":
      // No database connection is held here: readMode has already given its one back.
      await wait(crmTimeoutMs() + 1000);
      return Response.json({ error: "Too slow" }, { status: 504 });
    case "server_error":
      return Response.json({ error: "Server error" }, { status: 500 });
    case "unauthorized":
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    case "missing_field":
      return Response.json({ error: "A field is missing" }, { status: 422 });
  }
}

/** Sets how the mock CRM answers from now on. */
export async function PUT(request: Request): Promise<Response> {
  const body = parseJson(await request.text());
  const mode = CRM_MODES.find((known) => known === body?.mode);
  if (!mode) {
    const error = `mode must be one of: ${CRM_MODES.join(", ")}`;
    return Response.json({ error }, { status: 400 });
  }
  await crmPool.query("UPDATE mock_crm_settings SET mode = $1", [mode]);
  return Response.json({ mode });
}

async function readMode(): Promise<CrmMode> {
  const result = await crmPool.query<{ mode: CrmMode }>(
    "SELECT mode FROM mock_crm_settings",
  );
  const settings = result.rows[0];
  if (!settings) throw new Error("mock_crm_settings has no row");
  return settings.mode;
}

async function saveBooking(request: Request): Promise<Response> {
  const key = request.headers.get(HEADER_IDEMPOTENCY_KEY);
  if (!key) {
    const error = `Missing header: ${HEADER_IDEMPOTENCY_KEY}`;
    return Response.json({ error }, { status: 400 });
  }
  const json = await request.text();
  if (parseJson(json) === undefined) {
    return Response.json({ error: "Body is not JSON" }, { status: 400 });
  }

  try {
    // The same key again changes nothing, so sending twice never makes two bookings.
    const result = await crmPool.query(
      `INSERT INTO mock_crm_bookings (idempotency_key, booking) VALUES ($1, $2)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [key, json],
    );
    const isNew = result.rowCount === 1;
    return Response.json({ result: isNew ? "created" : "already_stored" });
  } catch (error) {
    // Uncaught, Next.js would log the whole database error, which can quote the booking
    // and so the customer's email. The message alone does not.
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("Mock CRM could not save a booking:", message);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

/** Returns undefined if the text is not JSON. JSON itself has no undefined. */
function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
