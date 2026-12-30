# Webhook Inspector

A booking platform sends booking events (webhooks) to other systems, such as a CRM. This app shows support staff each event, explains a failure in plain words, and lets them send it again safely.

**User:** a support person who does not write code.
**This is a small portfolio project.** Its owner, Karthik, must be able to explain every line in a job interview.

## Rules

- Write the simplest code that works. Add no feature, service or library that was not asked for. If something seems missing, ask.
- **No invented results.** A number goes in `docs/RESULTS.md` only if a command in this session produced it, with the command, date and output beside it. If a target is missed, write the real number.
- Mark numbers that need a person "PENDING: Karthik to measure", with exact steps. Never simulate a human trial.
- Never weaken, skip or delete a test to make it pass.
- No secrets in the repository. Put fake values in `.env.example`. Use invented sample data only: no real people, companies or brands.
- Do not deploy, create paid resources or merge to `main`. Write the steps for Karthik.
- `docs/DECISIONS.md`: one short entry per decision, in plain English: the problem, the options, the choice, why, and what we gave up.
- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. This version differs from older ones.

## Commands

| Command                | What it does                                                              |
| ---------------------- | ------------------------------------------------------------------------- |
| `scripts/dev-setup.sh` | Start PostgreSQL, create the database and `.env`. Run it in each session. |
| `npm run dev`          | Run the app on http://localhost:3000                                      |
| `npm run lint`         | ESLint                                                                    |
| `npm run format`       | Prettier (`format:check` only checks)                                     |
| `npm run typecheck`    | TypeScript                                                                |
| `npm test`             | Unit and integration tests (Vitest)                                       |
| `npm run build`        | Production build                                                          |
| `npm run test:e2e`     | Browser tests (Playwright). Run the build first.                          |
| `npm run migrate`      | Apply the SQL files in `db/migrations/`                                   |
| `npm run seed`         | Load 50 invented bookings                                                 |
| `npm run send-sample`  | Send one signed sample event                                              |

## Who owns what

| Files                                                                                                | Owner        |
| ---------------------------------------------------------------------------------------------------- | ------------ |
| `src/app/api/`, `src/lib/` (except `types.ts`), `db/` (except the schema), `scripts/`                | backend      |
| Pages and components in `src/app/` (not `api/`)                                                      | frontend     |
| `tests/`                                                                                             | tester       |
| `src/lib/types.ts`, `db/migrations/`, `package.json`, config files, `CLAUDE.md`, `.claude/`, `docs/` | orchestrator |

The reviewer reads everything and edits nothing. To change a file you do not own, ask the orchestrator.

## How the app must behave

### Receiving an event: `POST /api/webhooks`

1. Read the raw body before parsing it.
2. Headers: `x-event-id` (letters, digits, `_` and `-`, at most 100), `x-event-timestamp` (Unix seconds) and `x-event-signature` (lowercase hex).
3. The signature is HMAC SHA-256, keyed with `WEBHOOK_SECRET`, over `<event id>.<timestamp>.<raw body>`. Compare in constant time. Reject timestamps more than 5 minutes old or in the future.
4. If the check fails, return 401. Record only the time and reason, never the payload.
5. If it passes, store the event BEFORE processing it. Then process it and save the outcome.
6. Once the event is stored, return 200 even if processing failed.
7. A correctly signed event with broken JSON is still stored, and marked failed with `invalid_json`.
8. If the same event ID arrives twice, keep one event and return 200.

### Processing

- Send the booking to `CRM_URL` with a timeout of `CRM_TIMEOUT_MS`.
- Save every attempt with its time, result and error code. The codes are in `src/lib/types.ts`.
- The mock CRM can be told to return success, a timeout, a 500, a 401 or a "missing field" error (422).

### Sending again: `POST /api/events/[id]/resend`

- Lock the event so two clicks at the same moment cannot both send it.
- If the event already succeeded, do nothing and say so.
- Send the event ID to the CRM as an idempotency key. The mock CRM stores each ID once. This covers a crash after the CRM saved the booking but before we recorded it.
- The route calls `processEvent` and returns its `ProcessOutcome` as JSON. Status: 200 for `succeeded`, `failed` and `already_succeeded`, 409 for `in_progress`, 404 for `not_found`, 500 with an `error` field if something breaks.
- The page hides "Send again" for a delivered event and for `invalid_json`, because sending broken text again can never work.
- An event stored but never processed shows as "Not processed yet" and can be sent.

### Safety

- Mask customer emails in logs and in the event list, for example `k***@example.com`.
- Pages and the resend route need the password in `APP_PASSWORD`. `DEMO_MODE=true` opens them for the public demo, which uses invented data only.
- `src/proxy.ts` checks the password (HTTP Basic, any user name) before every request, except `POST /api/webhooks` (it has its signature) and `POST /api/mock-crm` (it plays another company's system). `PUT /api/mock-crm` needs the password even in demo mode. If `APP_PASSWORD` is not set, no password is accepted, so only the two open routes (and in demo mode the pages) work.
- Check the app against the current OWASP Top 10 and record every item in `docs/SECURITY.md`, including those that do not apply.

## Version notes

- TypeScript stays on 6.0: `typescript-eslint` does not support 7 yet.
- `npm install` prints peer warnings because some ESLint plugins do not list ESLint 10 yet. The Next.js docs say this is expected.
- Node runs the files in `scripts/` directly, without a build step. So files that scripts import must use relative imports ending in `.ts`, not `@/`.
