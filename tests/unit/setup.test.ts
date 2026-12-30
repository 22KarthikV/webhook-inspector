import { expect, test } from "vitest";
import { EVENT_STATUSES } from "@/lib/types";

// Proves that the test command and the "@/" import path work.
test("the test setup can import app code", () => {
  expect(EVENT_STATUSES).toContain("pending");
});
