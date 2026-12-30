import pg from "pg";

// The pool connects on the first query, not here. So importing this file is safe
// during the build, when DATABASE_URL may be missing.
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// pg reports a dropped connection as an "error" event. Without a listener, Node would stop
// the whole app. The first line covers idle connections, the second one those in use.
pool.on("error", logConnectionError);
pool.on("connect", (client) => client.on("error", logConnectionError));

function logConnectionError(error: Error): void {
  console.error("Database connection lost:", error.message);
}
