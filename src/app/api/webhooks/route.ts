/** Will check the signature, store the event, process it, then answer 200 or 401. */
export async function POST(request: Request): Promise<Response> {
  return Response.json({ error: "Not implemented yet" }, { status: 501 });
}
