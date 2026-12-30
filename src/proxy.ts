import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hasPassword } from "@/lib/auth";

// Next.js runs this before every request. There is no "matcher" list on purpose:
// a new page or route is protected without anyone having to remember it.
export function proxy(request: NextRequest): Response {
  const isAllowed =
    isOpenToOtherSystems(request) ||
    isOpenInDemo(request) ||
    hasPassword(request.headers.get("authorization"));
  if (isAllowed) return NextResponse.next();

  return new Response("Password needed", {
    status: 401,
    headers: {
      // This header makes the browser show its password box.
      "www-authenticate": 'Basic realm="Webhook Inspector", charset="UTF-8"',
    },
  });
}

/** Webhooks carry a signature instead. The mock CRM plays another company's system. */
function isOpenToOtherSystems(request: NextRequest): boolean {
  const { pathname } = request.nextUrl;
  return (
    request.method === "POST" &&
    (pathname === "/api/webhooks" || pathname === "/api/mock-crm")
  );
}

/** The demo is open, except for changing how the mock CRM answers. */
function isOpenInDemo(request: NextRequest): boolean {
  // That change is our only PUT. Checking the method and not the path means that
  // another spelling of the path, such as /api/mock%2Dcrm, cannot get around it.
  return process.env.DEMO_MODE === "true" && request.method !== "PUT";
}
