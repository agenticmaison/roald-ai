import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { nextMigrationName } from "../migrations.ts";
import { MIGRATIONS_DIR } from "../runner.ts";

const description = process.argv.slice(2).join(" ");
const filename = nextMigrationName(await readdir(MIGRATIONS_DIR), description);
const path = join(MIGRATIONS_DIR, filename);
await writeFile(path, `-- ${filename}\n`, { flag: "wx" });
console.log(`Created ${path}`);
