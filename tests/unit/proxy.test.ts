import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { proxy } from "@/proxy";
import { basicAuth } from "../helpers";

beforeEach(() => {
  vi.stubEnv("APP_PASSWORD", "right-password");
  vi.stubEnv("DEMO_MODE", "false");
});
afterEach(() => vi.unstubAllEnvs());

/** Asks the proxy. Returns "allowed", or the response that stopped the request. */
async function ask(method: string, path: string, authorization?: string) {
  const response = await proxy(
    new NextRequest(`http://localhost${path}`, {
      method,
      headers: authorization ? { authorization } : {},
    }),
  );
  // This header is how NextResponse.next() tells Next.js to go on.
  const goesOn = !response || response.headers.has("x-middleware-next");
  return goesOn ? "allowed" : response;
}

async function expectRefused(method: string, path: string, auth?: string) {
  const answer = await ask(method, path, auth);
  if (answer === "allowed") throw new Error(`${method} ${path} was allowed`);
  expect(answer.status).toBe(401);
  // Without this header the browser does not ask for the password.
  expect(answer.headers.get("www-authenticate")).toMatch(/^Basic/);
}

const pagesAndResend = [
  ["GET", "/"],
  ["GET", "/events/evt_1"],
  ["POST", "/api/events/evt_1/resend"],
] as const;

const needsPassword = [
  ...pagesAndResend,
  ["PUT", "/api/mock-crm"],
  ["GET", "/api/mock-crm"],
  ["DELETE", "/api/mock-crm"],
  ["GET", "/api/webhooks"],
  ["PUT", "/api/webhooks"],
  ["GET", "/unknown"],
  ["POST", "/api/webhooks/unknown"],
] as const;

describe("the password", () => {
  test.each(needsPassword)("%s %s needs it", async (method, path) => {
    await expectRefused(method, path);
    await expectRefused(method, path, basicAuth("wrong"));
    expect(await ask(method, path, basicAuth("right-password"))).toBe(
      "allowed",
    );
  });

  test.each(["/api/webhooks", "/api/mock-crm"])(
    "POST %s does not need it",
    async (path) => {
      expect(await ask("POST", path)).toBe("allowed");
    },
  );

  test("nothing gets in if APP_PASSWORD is not set", async () => {
    vi.stubEnv("APP_PASSWORD", undefined);
    await expectRefused("GET", "/");
    await expectRefused("GET", "/", basicAuth(""));
  });
});

describe("DEMO_MODE", () => {
  test.each(pagesAndResend)("true opens %s %s", async (method, path) => {
    vi.stubEnv("DEMO_MODE", "true");
    expect(await ask(method, path)).toBe("allowed");
  });

  test("true does not open PUT /api/mock-crm", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    await expectRefused("PUT", "/api/mock-crm");
    expect(await ask("PUT", "/api/mock-crm", basicAuth("right-password"))).toBe(
      "allowed",
    );
  });

  test.each([undefined, "", "1", "TRUE", "yes", "true "])(
    "the value '%s' opens nothing",
    async (value) => {
      vi.stubEnv("DEMO_MODE", value);
      for (const [method, path] of pagesAndResend) {
        await expectRefused(method, path);
      }
    },
  );
});
