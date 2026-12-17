import "server-only";
import { getPool } from "@repo/database";
import { createPgOpsStore, type OpsStore } from "./store";

// The operator screens' store, on the shared pool.

let store: OpsStore | undefined;

export const opsStore = (): OpsStore => {
  store ??= createPgOpsStore(getPool());
  return store;
};
