import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { hasPassword } from "@/lib/auth";
import { basicAuth } from "../helpers";

beforeEach(() => vi.stubEnv("APP_PASSWORD", "right-password"));
afterEach(() => vi.unstubAllEnvs());

test.each(["support", "someone-else", ""])(
  "the right password is accepted with any user name: '%s'",
  (user) => {
    expect(hasPassword(basicAuth("right-password", user))).toBe(true);
  },
);

test.each(["with:colon", ":", "pässwörd-密码"])(
  "a password may hold a colon or non-ASCII characters: %s",
  (password) => {
    vi.stubEnv("APP_PASSWORD", password);
    expect(hasPassword(basicAuth(password))).toBe(true);
    expect(hasPassword(basicAuth("right-password"))).toBe(false);
  },
);

test.each([
  ["wrong, same length", "wrong-password"],
  ["shorter", "right"],
  ["longer", "right-password-and-more"],
  ["ending in the right one after a colon", "x:right-password"],
  ["empty", ""],
])("a password that is %s is refused", (_name, password) => {
  expect(hasPassword(basicAuth(password))).toBe(false);
});

test.each([
  ["missing", null],
  ["empty", ""],
  ["without a scheme", basicAuth("right-password").replace("Basic ", "")],
  ["Bearer", basicAuth("right-password").replace("Basic", "Bearer")],
  ["without credentials", "Basic"],
  ["not base64", "Basic %%%"],
  // The right password, but no "user:" before it.
  ["without a colon", `Basic ${btoa("right-password")}`],
])("a header that is %s is refused", (_name, header) => {
  expect(hasPassword(header)).toBe(false);
});

describe.each([
  ["unset", undefined],
  ["empty", ""],
])("when APP_PASSWORD is %s", (_name, appPassword) => {
  test.each(["", "undefined", "right-password"])(
    "nothing is accepted, not even the password '%s'",
    (password) => {
      vi.stubEnv("APP_PASSWORD", appPassword);
      expect(hasPassword(basicAuth(password))).toBe(false);
      expect(hasPassword(null)).toBe(false);
    },
  );
});
