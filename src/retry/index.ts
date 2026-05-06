import { createResponsePromise } from "../response-promise.js";
import type {
  FetchyErrorLike,
  FetchyInstance,
  Method,
  RequestOptions,
  ResponsePromise
} from "../types.js";
import { computeBackoff, parseRetryAfter } from "./backoff.js";

export interface RetryOptions {
  /** Total attempts including the first. Must be >= 1. Default: 3. */
  attempts?: number;
  /** HTTP methods eligible for retry. Default: get/head/options/put/delete. */
  methods?: readonly Method[];
  /** Response status codes that trigger a retry. Default: 408, 425, 429, 5xx. */
  statusCodes?: readonly number[];
  /** If true, retry on network errors. Default: true. */
  retryOnNetworkError?: boolean;
  /** If true, retry on timeout. Default: false. */
  retryOnTimeout?: boolean;
  /** Backoff strategy. Default: "exponential". */
  backoff?: "fixed" | "exponential" | ((attempt: number) => number);
  /** Initial delay in ms. Default: 300. */
  initialDelay?: number;
  /** Max delay in ms for exponential backoff. Default: 10_000. */
  maxDelay?: number;
  /** Jitter factor 0–1. Default: 0.3. */
  jitter?: number;
  /** Respect Retry-After header on 429 and 503. Default: true. */
  respectRetryAfter?: boolean;
  /** Observability callback. */
  onRetry?: (info: { attempt: number; delayMs: number; error: FetchyErrorLike }) => void;
  /** Sleep injector; used in tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Random injector for jitter; used in tests. */
  random?: () => number;
}

interface ResolvedRetryOptions {
  attempts: number;
  methods: Set<string>;
  statusCodes: Set<number>;
  retryOnNetworkError: boolean;
  retryOnTimeout: boolean;
  backoff: "fixed" | "exponential" | ((attempt: number) => number);
  initialDelay: number;
  maxDelay: number;
  jitter: number;
  respectRetryAfter: boolean;
  onRetry: ((info: { attempt: number; delayMs: number; error: FetchyErrorLike }) => void) | undefined;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
}

const DEFAULT_METHODS: readonly Method[] = ["get", "head", "options", "put", "delete"];
const DEFAULT_STATUS: readonly number[] = [408, 425, 429, 500, 502, 503, 504];

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolve(options: RetryOptions): ResolvedRetryOptions {
  return {
    attempts: options.attempts ?? 3,
    methods: new Set((options.methods ?? DEFAULT_METHODS).map((m) => m.toLowerCase())),
    statusCodes: new Set(options.statusCodes ?? DEFAULT_STATUS),
    retryOnNetworkError: options.retryOnNetworkError ?? true,
    retryOnTimeout: options.retryOnTimeout ?? false,
    backoff: options.backoff ?? "exponential",
    initialDelay: options.initialDelay ?? 300,
    maxDelay: options.maxDelay ?? 10_000,
    jitter: options.jitter ?? 0.3,
    respectRetryAfter: options.respectRetryAfter ?? true,
    onRetry: options.onRetry,
    sleep: options.sleep ?? defaultSleep,
    random: options.random ?? Math.random
  };
}

function isRetryable(
  error: FetchyErrorLike,
  method: Method,
  config: ResolvedRetryOptions
): boolean {
  if (!config.methods.has(method)) return false;
  if (error.name === "AbortError") return false;
  if (error.name === "TimeoutError") return config.retryOnTimeout;
  if (error.name === "NetworkError") return config.retryOnNetworkError;
  if (error.name === "HttpError") {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" && config.statusCodes.has(status);
  }
  return false;
}

function computeDelay(
  attempt: number,
  error: FetchyErrorLike,
  config: ResolvedRetryOptions
): number {
  if (config.respectRetryAfter && error.name === "HttpError") {
    const res = (error as { response?: Response }).response;
    const header = res?.headers.get("retry-after") ?? null;
    const parsed = parseRetryAfter(header);
    if (parsed !== undefined) return parsed;
  }
  return computeBackoff({
    attempt,
    initialDelay: config.initialDelay,
    maxDelay: config.maxDelay,
    jitter: config.jitter,
    strategy: config.backoff,
    random: config.random
  });
}

/**
 * Wrap a `FetchyInstance` with retry behaviour. The returned instance retries
 * per §6.3 decision logic; `AbortError` is never retried.
 *
 * Each call to a method runs the full pipeline (via the wrapped instance) and,
 * on a retryable error, sleeps and reissues. Parse methods on the returned
 * `ResponsePromise` see the final successful `Response`.
 */
export function withRetry(instance: FetchyInstance, options: RetryOptions): FetchyInstance {
  const config = resolve(options);

  const retryLoop = async (
    method: Method,
    makeCall: () => Promise<Response>
  ): Promise<Response> => {
    let attemptIndex = 0;
    for (;;) {
      try {
        return await makeCall();
      } catch (err) {
        const error = err as FetchyErrorLike;
        const canRetry = isRetryable(error, method, config);
        const hasRemaining = attemptIndex + 1 < config.attempts;
        if (!canRetry || !hasRemaining) throw err;
        attemptIndex += 1;
        const delayMs = computeDelay(attemptIndex, error, config);
        config.onRetry?.({ attempt: attemptIndex, delayMs, error });
        await config.sleep(delayMs);
      }
    }
  };

  const wrapMethod = <T>(method: Method) =>
    (path: string | URL, opts?: RequestOptions): ResponsePromise<T> =>
      createResponsePromise<T>(() =>
        retryLoop(method, () => (instance[method] as (p: string | URL, o?: RequestOptions) => ResponsePromise<T>)(path, opts))
      );

  return {
    get: <T = unknown>(p: string | URL, o?: RequestOptions) => wrapMethod<T>("get")(p, o),
    post: <T = unknown>(p: string | URL, o?: RequestOptions) => wrapMethod<T>("post")(p, o),
    put: <T = unknown>(p: string | URL, o?: RequestOptions) => wrapMethod<T>("put")(p, o),
    patch: <T = unknown>(p: string | URL, o?: RequestOptions) => wrapMethod<T>("patch")(p, o),
    delete: <T = unknown>(p: string | URL, o?: RequestOptions) => wrapMethod<T>("delete")(p, o),
    head: (p: string | URL, o?: RequestOptions) => wrapMethod<never>("head")(p, o),
    options: (p: string | URL, o?: RequestOptions) => wrapMethod<never>("options")(p, o),
    extend: (opts) => withRetry(instance.extend(opts), options)
  };
}

export { computeBackoff, parseRetryAfter } from "./backoff.js";
