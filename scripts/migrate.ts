// Runs each file in db/migrations/ once, in name order, and remembers which ones ran.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const folder = new URL("../db/migrations/", import.meta.url);

async function runMigration(client: pg.Client, name: string): Promise<void> {
  const sql = await readFile(new URL(name, folder), "utf8");
  // One transaction for the file and its record, so we never have one without the other.
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [
    name,
  ]);
  await client.query("COMMIT");
  console.log(`Applied ${name}`);
}

async function migrate(client: pg.Client): Promise<void> {
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name       TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
  const applied = await client.query<{ name: string }>(
    "SELECT name FROM schema_migrations",
  );
  const done = new Set(applied.rows.map((row) => row.name));
  const files = (await readdir(folder)).filter((name) => name.endsWith(".sql"));
  const waiting = files.filter((name) => !done.has(name)).sort();

  for (const name of waiting) await runMigration(client, name);
  if (waiting.length === 0) console.log("Nothing to do: already up to date.");
}

// Without this check, pg would quietly try a default local database.
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await migrate(client);
} catch (error) {
  console.error("Migration failed:", error);
  process.exitCode = 1;
} finally {
  // Closing the connection also rolls back a migration that failed halfway.
  await client.end();
}
