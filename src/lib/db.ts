import pg from "pg";

/** For everything that is quick: storing events and reading them. */
export const pool = createPool(10);

/**
 * Only for sending events to the CRM. Each send keeps its connection until the CRM answers.
 * If the CRM is slow, sends wait here for each other, and new events can still be stored.
 */
export const sendPool = createPool(10);

function createPool(max: number): pg.Pool {
  // A pool connects on its first query, not here. So importing this file is safe
  // during the build, when DATABASE_URL may be missing.
  const newPool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max,
  });
  // pg reports a dropped connection as an "error" event. Without a listener, Node would
  // stop the whole app. The first line covers idle connections, the second those in use.
  newPool.on("error", logConnectionError);
  newPool.on("connect", (client) => client.on("error", logConnectionError));
  return newPool;
}

function logConnectionError(error: Error): void {
  console.error("Database connection lost:", error.message);
}
