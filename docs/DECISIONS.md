# Decisions

## TypeScript 6 instead of 7

- **Problem:** the newest TypeScript is 7, but the lint tools do not support it yet.
- **Options:** use 7 without type-aware linting, or stay on 6.
- **Choice:** 6.0.3, the newest version `typescript-eslint` accepts.
- **We gave up:** the faster compiler in version 7. In a project this small it makes no real difference.

## Raw body stored as bytes

- **Problem:** a correctly signed event must be stored even if its body is broken. PostgreSQL text columns refuse some bytes, such as a zero byte.
- **Options:** a `TEXT` column, a `JSONB` column, or a `BYTEA` (bytes) column.
- **Choice:** `BYTEA`, because it accepts any body and keeps exactly what was signed.
- **We gave up:** easy reading and searching of the body inside the database. The app turns it into text to show it.

## Row lock while sending

- **Problem:** two clicks at the same moment must not both send the event.
- **Options:** a "being sent" column with an expiry time, or a PostgreSQL row lock held while we call the CRM.
- **Choice:** the row lock (`SELECT ... FOR UPDATE NOWAIT`). If the app crashes, PostgreSQL releases the lock by itself. The second click gets an answer at once instead of waiting.
- **We gave up:** one database connection stays busy during each call to the CRM. So sends have their own 10 connections (`sendPool` in `src/lib/db.ts`). When the CRM is slow, sends wait for each other, but new events are still stored at once. The mock CRM also has its own connections, because otherwise each send could hold a connection that the mock CRM needs to answer it.

## Mock CRM told how to answer through the database

- **Problem:** the mock CRM must fail on purpose, and stop failing later so that sending again can work.
- **Options:** an environment variable, a value in memory, or a database row.
- **Choice:** one database row, changed with `PUT /api/mock-crm`. It needs no restart, and it works when the host runs several copies of the app.
- **We gave up:** different answers for different events at the same moment. The setting applies to every request.

## Event ID format is restricted

- **Problem:** the signature covers `<event id>.<timestamp>.<body>`. If an ID could contain a dot, two different messages could produce the same signed text.
- **Options:** escape the parts, or limit which characters an ID may have.
- **Choice:** letters, digits, `_` and `-`, at most 100. This also makes IDs safe in web addresses.
- **We gave up:** support for senders whose IDs use other characters.

## One function for the first send and every later one

- **Problem:** "process" and "send again" need the same steps: lock, check, send, record.
- **Options:** two functions, or one used by both routes.
- **Choice:** one, `processEvent`. The rules against double sending exist in one place only.
- **We gave up:** a function with "resend" in its name.

## Password checked in one place

- **Problem:** the pages and the resend route need a password, but the brief asks for no user accounts.
- **Options:** a login page with a session cookie, or the browser's own password box (HTTP Basic).
- **Choice:** HTTP Basic, checked in `src/proxy.ts` before every request. A new page is protected without anyone having to remember it.
- **We gave up:** a nicer login page, a log-out button and separate users. It is only safe over HTTPS, which the host provides.
