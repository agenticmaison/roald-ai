import "server-only";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { keys } from "./keys";

// One Pool per server process. Kept on globalThis so dev hot reloads reuse it.
const globalForDb = globalThis as unknown as { roaldPool?: Pool };

/** The shared Pool. Created on first use. Better Auth is given this same Pool. */
export const getPool = (): Pool => {
  if (!globalForDb.roaldPool) {
    globalForDb.roaldPool = new Pool({
      connectionString: keys().DATABASE_URL,
    });
  }
  return globalForDb.roaldPool;
};

export type Queryable = Pick<Pool | PoolClient, "query">;

/** Runs one parameterised statement and returns its rows. */
export const query = async <T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  db: Queryable = getPool()
): Promise<T[]> => {
  const result = await db.query<T>(text, params);
  return result.rows;
};

/**
 * Runs `fn` inside one transaction on one connection. Commits if `fn`
 * resolves, rolls back if it throws. Pass `tx` to `query` inside `fn`.
 */
export const transaction = async <T>(
  fn: (tx: PoolClient) => Promise<T>
): Promise<T> => {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
