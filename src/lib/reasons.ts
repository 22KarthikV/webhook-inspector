import type { ErrorCode, Explanation } from "./types.ts";

/** Will turn an error code into words a support person understands. */
export function explainError(code: ErrorCode): Explanation {
  throw new Error("Not implemented: explainError");
}
