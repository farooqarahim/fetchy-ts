/**
 * All public types for fetchy.
 *
 * This module contains no runtime code — only types — so importing it from
 * tree-shaken consumers costs zero bytes.
 */

/** Lowercase literal union of the seven supported HTTP methods. */
export type Method = "get" | "post" | "put" | "patch" | "delete" | "head" | "options";

/** Stable error codes. Additions allowed in minor versions; removals require a major. */
export type FetchyErrorCode =
  | "INVALID_URL"
  | "INVALID_BODY"
  | "HTTP_ERROR"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "ABORTED"
  | "INVALID_OPTIONS";

/** Accepted shapes for request/instance headers. */
export type HeadersInit_ =
  | Headers
  | Record<string, string | string[] | undefined>
  | [string, string][];

/** Accepted shapes for search params. Nested objects are not supported. */
export type SearchParamsInit =
  | string
  | URLSearchParams
  | Record<
      string,
      string | number | boolean | null | undefined | Array<string | number | boolean>
    >;

/** Accepted request body types. Class instances (other than platform types) are rejected. */
export type BodyInit_ =
  | string
  | ArrayBuffer
  | Blob
  | FormData
  | URLSearchParams
  | ReadableStream<Uint8Array>
  | null
  | Record<string, unknown>
  | Array<unknown>;

export interface Hooks {
  beforeRequest?: BeforeRequestHook[];
  afterResponse?: AfterResponseHook[];
  onError?: OnErrorHook[];
}

export type BeforeRequestHook = (request: Request) => Request | void | Promise<Request | void>;
export type AfterResponseHook = (
  request: Request,
  response: Response
) => Response | void | Promise<Response | void>;

/**
 * `onError` receives the normalized `FetchyError`. Returning a value does not
 * replace the error — hooks are observability only (§9.6, §8.5).
 */
export type OnErrorHook = (
  request: Request,
  error: FetchyErrorLike
) => void | Promise<void>;

/**
 * Structural supertype of the real `FetchyError` class. We don't import the
 * class into `types.ts` because runtime code must not leak into the type-only
 * module; consumers that need the class import it from `./errors`.
 */
export interface FetchyErrorLike extends Error {
  readonly name: string;
  readonly code: FetchyErrorCode;
  readonly request: Request;
  readonly cause?: unknown;
}

export interface FetchyOptions {
  /** Absolute URL used as prefix for relative paths. */
  baseUrl?: string | URL;
  /** Default headers merged into every request. */
  headers?: HeadersInit_;
  /** Default query string parameters appended to every request. */
  searchParams?: SearchParamsInit;
  /** Request timeout in ms. 0 or omitted = no timeout. */
  timeout?: number;
  /** User-provided AbortSignal combined with the instance signal. */
  signal?: AbortSignal;
  /** When true (default), non-2xx responses throw HttpError. */
  throwHttpErrors?: boolean;
  /** Hook callbacks. */
  hooks?: Hooks;
  /** Custom fetch implementation. Defaults to globalThis.fetch. */
  fetch?: typeof fetch;
  /** Credentials mode. Passed to fetch. */
  credentials?: RequestCredentials;
}

export interface RequestOptions {
  headers?: HeadersInit_;
  searchParams?: SearchParamsInit;
  body?: BodyInit_;
  /** Override instance timeout. 0 = no timeout for this request. */
  timeout?: number;
  /** Caller-provided AbortSignal, composed with instance + timeout. */
  signal?: AbortSignal;
  /**
   * Required by Node's fetch implementation when sending a ReadableStream
   * request body. Ignored by runtimes that do not need it.
   */
  duplex?: "half";
  hooks?: Hooks;
  throwHttpErrors?: boolean;
}

/**
 * A thenable that resolves to `Response` and also carries body-parsing shortcuts.
 * Calling `.json()` / `.text()` / etc. buffers the body once and decodes from
 * the cached `ArrayBuffer` on subsequent calls.
 */
export interface ResponsePromise<T> extends Promise<Response> {
  json(): Promise<T>;
  text(): Promise<string>;
  blob(): Promise<Blob>;
  arrayBuffer(): Promise<ArrayBuffer>;
  formData(): Promise<FormData>;
}

export interface FetchyInstance {
  get<T = unknown>(path: string | URL, options?: RequestOptions): ResponsePromise<T>;
  post<T = unknown>(path: string | URL, options?: RequestOptions): ResponsePromise<T>;
  put<T = unknown>(path: string | URL, options?: RequestOptions): ResponsePromise<T>;
  patch<T = unknown>(path: string | URL, options?: RequestOptions): ResponsePromise<T>;
  delete<T = unknown>(path: string | URL, options?: RequestOptions): ResponsePromise<T>;
  head(path: string | URL, options?: RequestOptions): ResponsePromise<never>;
  options(path: string | URL, options?: RequestOptions): ResponsePromise<never>;
  /** Return a new instance with options merged over the current ones. */
  extend(options: FetchyOptions): FetchyInstance;
}
