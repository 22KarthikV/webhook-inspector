/** Will act as the customer's CRM: save the booking once, or fail as told. */
export async function POST(request: Request): Promise<Response> {
  return Response.json({ error: "Not implemented yet" }, { status: 501 });
}

/** Will set how the mock CRM answers from now on (see CrmMode). */
export async function PUT(request: Request): Promise<Response> {
  return Response.json({ error: "Not implemented yet" }, { status: 501 });
}
