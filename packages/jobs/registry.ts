import type { Job } from "./queue";

export interface JobContext {
  job: Job;
  /** Aborts when the job's lease runs out; stop work when it fires. */
  signal: AbortSignal;
}

/** Runs one job. The resolved value is stored in `jobs.result` (JSON). */
export type JobHandler = (
  payload: unknown,
  ctx: JobContext
) => Promise<unknown>;

/** Throw this from a handler to fail the job now, without more attempts. */
export class PermanentJobError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PermanentJobError";
  }
}

export type JobRegistry = Map<string, JobHandler>;

export const createRegistry = (): JobRegistry => new Map();

export const registerJob = (
  registry: JobRegistry,
  kind: string,
  handler: JobHandler
): void => {
  if (registry.has(kind)) {
    throw new Error(`A handler for job kind "${kind}" is already registered.`);
  }
  registry.set(kind, handler);
};

/** The app's handlers. Real kinds (website read, synthesis, review) come later. */
export const registry: JobRegistry = createRegistry();

// Does nothing and returns its payload. Used by tests and to check the runner.
registerJob(registry, "noop", (payload) => Promise.resolve(payload ?? null));
