import { expect, test } from "vitest";
import { explainError } from "@/lib/reasons";
import { ERROR_CODES } from "@/lib/types";

test.each(ERROR_CODES)("%s is explained without showing the code", (code) => {
  const { title, whatHappened, whatToDo } = explainError(code);

  for (const text of [title, whatHappened, whatToDo]) {
    expect(text.trim()).not.toBe("");
    expect(text).not.toContain(code);
  }
});
