/** Will send one stored event to the CRM again and say what happened. */
export async function POST(
  request: Request,
  context: RouteContext<"/api/events/[id]/resend">,
): Promise<Response> {
  return Response.json({ error: "Not implemented yet" }, { status: 501 });
}
