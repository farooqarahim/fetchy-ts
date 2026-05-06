import type { FetchyErrorCode } from "./types.js";

/**
 * Return a URL string with the query string and hash stripped. Used in error
 * messages so API keys / session tokens / user identifiers passed as query
 * parameters are not echoed into stacks or logs. The full URL is still
 * available on `error.request.url` for callers that explicitly opt in.
 */
export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url.split("?")[0] ?? url;
  }
}

export class FetchyError extends Error {
  override readonly name: string = "FetchyError";
  readonly request: Request;
  readonly code: FetchyErrorCode;
  override readonly cause?: unknown;

  constructor(
    message: string,
    options: { request: Request; code: FetchyErrorCode; cause?: unknown }
  ) {
    super(message);
    this.request = options.request;
    this.code = options.code;
    if ("cause" in options) this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class HttpError extends FetchyError {
  override readonly name = "HttpError";
  readonly response: Response;
  readonly status: number;

  constructor(request: Request, response: Response) {
    super(
      `Request failed with status ${response.status}: ${request.method.toUpperCase()} ${redactUrl(
        request.url
      )}`,
      { request, code: "HTTP_ERROR" }
    );
    this.response = response;
    this.status = response.status;
  }
}

export class TimeoutError extends FetchyError {
  override readonly name = "TimeoutError";
  readonly timeoutMs: number;

  constructor(request: Request, timeoutMs: number) {
    super(
      `Request timed out after ${timeoutMs}ms: ${request.method.toUpperCase()} ${redactUrl(
        request.url
      )}`,
      { request, code: "TIMEOUT" }
    );
    this.timeoutMs = timeoutMs;
  }
}

export class NetworkError extends FetchyError {
  override readonly name = "NetworkError";

  constructor(request: Request, cause: unknown) {
    super(`Network error: ${request.method.toUpperCase()} ${redactUrl(request.url)}`, {
      request,
      code: "NETWORK_ERROR",
      cause
    });
  }
}

export class AbortError extends FetchyError {
  override readonly name = "AbortError";

  constructor(request: Request, cause?: unknown) {
    super(`Request aborted: ${request.method.toUpperCase()} ${redactUrl(request.url)}`, {
      request,
      code: "ABORTED",
      cause
    });
  }
}

/**
 * Construct an `INVALID_URL` error. A `Request` is required on every
 * `FetchyError`; callers that fail before a request exists pass a dummy
 * `new Request("about:invalid")` and rely on the redacted message.
 */
export function invalidUrl(message: string, request: Request): FetchyError {
  return new FetchyError(message, { request, code: "INVALID_URL" });
}

export function invalidBody(message: string, request: Request): FetchyError {
  return new FetchyError(message, { request, code: "INVALID_BODY" });
}

export function invalidOptions(message: string, request: Request): FetchyError {
  return new FetchyError(message, { request, code: "INVALID_OPTIONS" });
}

/**
 * Normalize any error thrown inside the pipeline into a `FetchyError` subclass.
 * §9.5.
 */
export function normalizeError(
  err: unknown,
  request: Request,
  timeoutSignal: AbortSignal | undefined,
  timeoutMs: number
): FetchyError {
  if (err instanceof FetchyError) return err;

  // AbortError → either Timeout or Abort depending on which signal fired.
  if (isAbortLike(err)) {
    if (timeoutSignal?.aborted && timeoutMs > 0) {
      return new TimeoutError(request, timeoutMs);
    }
    return new AbortError(request, err);
  }

  return new NetworkError(request, err);
}

function isAbortLike(err: unknown): boolean {
  if (typeof DOMException !== "undefined" && err instanceof DOMException) {
    return err.name === "AbortError" || err.name === "TimeoutError";
  }
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
}
