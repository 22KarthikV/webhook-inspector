import { expect, test, type Page } from "@playwright/test";
import { explainError } from "@/lib/reasons";
import {
  EMAIL,
  bookingBody,
  cleanUp,
  db,
  insertAttempt,
  insertEvent,
  setCrmMode,
} from "../helpers";

test.afterEach(cleanUp);
test.afterAll(() => db.end());

const timeoutReason = explainError("crm_timeout").title;

/** An event that failed once, because the CRM was too slow. */
async function insertFailedEvent(): Promise<string> {
  const id = await insertEvent(bookingBody(), "failed");
  await insertAttempt(id, "crm_timeout", "2026-01-01T10:00:00Z");
  return id;
}

const sendButton = (page: Page) =>
  page.getByRole("button", { name: "Send again" });
const status = (page: Page, words: string) =>
  page.locator("main").getByText(words, { exact: true });
const attempts = (page: Page) => page.getByRole("listitem");

async function expectDelivered(page: Page) {
  await expect(page.getByRole("status")).toContainText("Delivered");
  await expect(status(page, "Delivered")).toBeVisible();
  await expect(attempts(page)).toHaveCount(2);
  await expect(sendButton(page)).toHaveCount(0);
}

test("a support person finds a failed event, reads why, and sends it again", async ({
  page,
}) => {
  const id = await insertFailedEvent();

  await page.goto("/");
  const row = page.getByRole("row").filter({ hasText: id });
  await expect(row).toContainText("r***@example.com");
  await expect(row).toContainText("Failed");
  await expect(row).toContainText(timeoutReason);
  await row.getByRole("link").click();

  const reason = page.getByText(timeoutReason, { exact: true });
  const payload = page.getByText('"bookingId": "bk_test"');
  await expect(reason).toBeVisible();
  await expect(payload).toBeVisible();
  // Beside it, not below it.
  const reasonBox = (await reason.boundingBox())!;
  expect((await payload.boundingBox())!.x).toBeGreaterThan(
    reasonBox.x + reasonBox.width,
  );
  await expect(attempts(page)).toHaveCount(1);

  await sendButton(page).click();
  await expectDelivered(page);
});

test("the same works with only the keyboard", async ({ page }) => {
  const id = await insertFailedEvent();
  await page.goto("/");

  await tabTo(page, `View event ${id}`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: id })).toBeVisible();

  await tabTo(page, "Send again");
  await page.keyboard.press("Enter");
  await expectDelivered(page);
  // The button is gone, so the focus must have moved to the message.
  await expect(page.getByRole("status")).toBeFocused();
});

/** Presses Tab until the element with this text has the focus. */
async function tabTo(page: Page, text: string) {
  const focused = page.locator(":focus");
  for (let presses = 0; presses < 100; presses++) {
    await page.keyboard.press("Tab");
    if ((await focused.allTextContents()).includes(text)) return;
  }
  throw new Error(`Tab never reached "${text}"`);
}

test("failing again shows a message, the new reason and a new attempt", async ({
  page,
}) => {
  const id = await insertFailedEvent();
  await setCrmMode("unauthorized");
  await page.goto(`/events/${id}`);

  await sendButton(page).click();

  await expect(page.getByRole("status")).toContainText("not delivered");
  await expect(
    page.getByText(explainError("crm_unauthorized").title, { exact: true }),
  ).toBeVisible();
  await expect(attempts(page)).toHaveCount(2);
  await expect(sendButton(page)).toBeEnabled();
});

test("a lost connection never looks like a success", async ({ page }) => {
  const id = await insertFailedEvent();
  await page.goto(`/events/${id}`);
  await page.route("**/resend", (route) => route.abort());

  await sendButton(page).click();

  await expect(page.getByRole("status")).toContainText("we do not know");
  await expect(page.getByRole("status")).not.toContainText("Delivered");
  await expect(sendButton(page)).toBeEnabled();
});

test("an event that was never processed says so and can be sent", async ({
  page,
}) => {
  const id = await insertEvent();
  await page.goto("/");
  const row = page.getByRole("row").filter({ hasText: id });
  await expect(row).toContainText("Not processed yet");
  await row.getByRole("link").click();
  await expect(status(page, "Not processed yet")).toBeVisible();

  await sendButton(page).click();

  await expect(status(page, "Delivered")).toBeVisible();
  await expect(attempts(page)).toHaveCount(1);
});

test("a delivered event cannot be sent again", async ({ page }) => {
  const id = await insertEvent(bookingBody(), "succeeded");
  await insertAttempt(id, null, "2026-01-01T10:00:00Z");
  await page.goto(`/events/${id}`);

  await expect(status(page, "Delivered")).toBeVisible();
  await expect(sendButton(page)).toHaveCount(0);
});

test("broken text is shown as text and cannot be sent again", async ({
  page,
}) => {
  const body = '{"service": "<b>Haircut</b>",';
  const id = await insertEvent(body, "failed");
  await insertAttempt(id, "invalid_json", "2026-01-01T10:00:00Z");
  await page.goto(`/events/${id}`);

  await expect(page.getByText(body, { exact: true })).toBeVisible();
  await expect(sendButton(page)).toHaveCount(0);
});

test("an unknown event shows a friendly page with a way back", async ({
  page,
}) => {
  await page.goto("/events/unknown_event");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "We could not find that",
  );
  await page.getByRole("link", { name: "See all events" }).click();
  await expect(page.getByRole("heading", { name: "Events" })).toBeVisible();
});

test("the full email is nowhere in the HTML of the list", async ({ page }) => {
  const id = await insertFailedEvent();

  const html = await (await page.request.get("/")).text();

  expect(html).toContain(id);
  expect(html).toContain("r***@example.com");
  expect(html).not.toContain(EMAIL);
});

test("without the password the running app answers 401", async ({
  baseURL,
}) => {
  const id = await insertFailedEvent();
  const requests = [
    ["GET", "/"],
    ["GET", `/events/${id}`],
    ["GET", "/unknown"],
    ["POST", `/api/events/${id}/resend`],
    ["PUT", "/api/mock-crm"],
  ] as const;

  for (const [method, path] of requests) {
    // fetch, unlike page, does not know the password.
    const response = await fetch(`${baseURL}${path}`, { method });
    expect(response.status, `${method} ${path}`).toBe(401);
    expect(await response.text()).not.toContain(EMAIL);
  }
});
