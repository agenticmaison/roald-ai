import { Client } from "pg";
import { runMigrations } from "../runner.ts";
import { loadDatabaseUrl } from "./env.ts";

const client = new Client({ connectionString: loadDatabaseUrl() });
await client.connect();
try {
  const applied = await runMigrations(client, undefined, (line) =>
    console.log(line)
  );
  console.log(
    applied.length === 0
      ? "Nothing to apply: the database is up to date."
      : `Applied ${applied.length} migration(s).`
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.end();
}
