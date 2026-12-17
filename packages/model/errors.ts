// Typed errors for model calls. `code` is safe to log and to store in
// model_usage.error; `message` is for developers and never holds prompt or
// reply text.

export type ModelErrorCode =
  | "config"
  | "blocked_maker"
  | "http"
  | "timeout"
  | "aborted"
  | "network"
  | "provider_error"
  | "bad_response"
  | "bad_structured_output"
  /** The reply hit max_tokens before it was complete. */
  | "truncated"
  | "served_model_mismatch";

export class ModelError extends Error {
  readonly code: ModelErrorCode;

  constructor(code: ModelErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ModelError";
    this.code = code;
  }

  /** Short text for model_usage.error and logs. */
  get summary(): string {
    return this.code;
  }
}

/** A purpose has no model configured, or the configured one is not allowed. */
export class ModelConfigError extends ModelError {
  constructor(message: string, code: "config" | "blocked_maker" = "config") {
    super(code, message);
    this.name = "ModelConfigError";
  }
}

/** OpenRouter answered with a non-2xx status. */
export class ModelHttpError extends ModelError {
  readonly status: number;

  constructor(status: number, options?: ErrorOptions) {
    super("http", `OpenRouter returned HTTP ${status}`, options);
    this.name = "ModelHttpError";
    this.status = status;
  }

  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }

  override get summary(): string {
    return `http_${this.status}`;
  }
}

/** The request ran past the purpose's timeout. */
export class ModelTimeoutError extends ModelError {
  constructor(timeoutMs: number, options?: ErrorOptions) {
    super("timeout", `Model call timed out after ${timeoutMs} ms`, options);
    this.name = "ModelTimeoutError";
  }
}

/** The caller aborted the request (for example the user left the page). */
export class ModelAbortedError extends ModelError {
  constructor(options?: ErrorOptions) {
    super("aborted", "Model call was aborted", options);
    this.name = "ModelAbortedError";
  }
}

/** The connection failed before a response arrived. */
export class ModelNetworkError extends ModelError {
  constructor(options?: ErrorOptions) {
    super("network", "Could not reach OpenRouter", options);
    this.name = "ModelNetworkError";
  }
}

/** The provider reported an error inside a 200 response or stream. */
export class ModelProviderError extends ModelError {
  readonly providerCode: string | number | undefined;

  constructor(providerCode: string | number | undefined) {
    super("provider_error", `Provider error ${providerCode ?? "(no code)"}`);
    this.name = "ModelProviderError";
    this.providerCode = providerCode;
  }

  override get summary(): string {
    return this.providerCode === undefined
      ? "provider_error"
      : `provider_error_${this.providerCode}`;
  }
}

/** The response did not have the shape OpenRouter documents. */
export class ModelResponseError extends ModelError {
  constructor(
    message: string,
    code:
      | "bad_response"
      | "bad_structured_output"
      | "truncated" = "bad_response",
    options?: ErrorOptions
  ) {
    super(code, message, options);
    this.name = "ModelResponseError";
  }
}

/** The model or provider that served the reply is not the one the policy allows. */
export class ModelMismatchError extends ModelError {
  readonly requestedModel: string;
  readonly servedModel: string | null;
  readonly servedProvider: string | null;

  constructor(
    reason: string,
    requestedModel: string,
    servedModel: string | null,
    servedProvider: string | null
  ) {
    super(
      "served_model_mismatch",
      `Served by ${servedModel ?? "unknown model"} via ${servedProvider ?? "unknown provider"}, but the policy allows ${requestedModel} (${reason})`
    );
    this.name = "ModelMismatchError";
    this.requestedModel = requestedModel;
    this.servedModel = servedModel;
    this.servedProvider = servedProvider;
  }
}
