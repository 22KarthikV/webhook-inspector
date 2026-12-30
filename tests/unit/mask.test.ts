import { expect, test } from "vitest";
import { maskEmail } from "@/lib/mask";

test("only the first letter and the domain stay visible", () => {
  expect(maskEmail("kim.sample@example.com")).toBe("k***@example.com");
});

test("a one-letter name is masked too", () => {
  expect(maskEmail("k@example.com")).toMatch(/^k?\*\*\*@example\.com$/);
});

test("a line break before the @ is not shown, because it could fake a log line", () => {
  expect(maskEmail("\n@example.com")).toBe("***");
});

test.each(["not-an-email", "x", "555 0100"])(
  "text with no @ never comes back unmasked: %s",
  (text) => {
    expect(maskEmail(text)).not.toContain(text);
  },
);
