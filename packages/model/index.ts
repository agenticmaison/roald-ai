import "server-only";
import { getPool } from "@repo/database";
import {
  type CallInput,
  type CompleteResult,
  createModelClient,
  type ModelClient,
  type ModelStream,
  type Structured,
} from "./client";
import { devBaseUrl } from "./dev-only";
import { keys } from "./keys";
import { insertUsage } from "./usage";

export type {
  CallInput,
  CallResult,
  ChatMessage,
  CompleteResult,
  ModelStream,
  Structured,
  Subject,
} from "./client";
export { assertNoDevOnlyEnvInProduction, isProduction } from "./dev-only";
export * from "./errors";
export {
  BLOCKED_MAKERS,
  PURPOSES,
  type Purpose,
  type ResolvedPolicy,
  resolvePolicy,
} from "./policy";

let client: ModelClient | undefined;

const getClient = (): ModelClient => {
  if (!client) {
    const env = keys();
    client = createModelClient({
      apiKey: env.OPENROUTER_API_KEY,
      baseUrl: devBaseUrl(),
      env,
      fetch: (input, init) => fetch(input, init),
      recordUsage: (row) => insertUsage(getPool(), row),
    });
  }
  return client;
};

/** One non-streamed model reply. Writes one model_usage row. */
export function complete(input: CallInput): Promise<CompleteResult<undefined>>;
export function complete<T>(
  input: CallInput & { structured: Structured<T> }
): Promise<CompleteResult<T>>;
export function complete<T>(
  input: CallInput & { structured?: Structured<T> }
): Promise<CompleteResult<T | undefined>> {
  return getClient().complete(
    input as CallInput & { structured: Structured<T> }
  );
}

/** A streamed model reply. Writes one model_usage row when it ends. */
export const stream = (input: CallInput): ModelStream =>
  getClient().stream(input);
