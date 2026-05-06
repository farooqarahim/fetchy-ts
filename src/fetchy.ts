import { classifyBody } from "./body.js";
import {
  FetchyError,
  HttpError,
  invalidOptions,
  normalizeError
} from "./errors.js";
import { hasHeader, mergeHeaders } from "./headers.js";
import { mergeHooks, runAfterResponse, runBeforeRequest, runOnError } from "./hooks.js";
import type { NormalizedHooks } from "./hooks.js";
import { createResponsePromise } from "./response-promise.js";
import { composeSignal } from "./timeout.js";
import type {
  FetchyInstance,
  FetchyOptions,
  HeadersInit_,
  Method,
  RequestOptions,
  ResponsePromise,
  SearchParamsInit
} from "./types.js";
import { mergeSearchParams, resolveUrl } from "./url.js";

const DEFAULT_ACCEPT = "application/json, text/plain;q=0.9, */*;q=0.8";

interface ResolvedOptions {
  baseUrl: string | URL | undefined;
  headers: HeadersInit_ | undefined;
  searchParams: SearchParamsInit | undefined;
  timeout: number;
  signal: AbortSignal | undefined;
  throwHttpErrors: boolean;
  hooks: NormalizedHooks;
  fetch: typeof fetch | undefined;
  credentials: RequestCredentials | undefined;
}

function resolveOptions(
  parent: ResolvedOptions | undefined,
  next: FetchyOptions | undefined
): ResolvedOptions {
  const base: ResolvedOptions = parent ?? {
    baseUrl: undefined,
    headers: undefined,
    searchParams: undefined,
    timeout: 0,
    signal: undefined,
    throwHttpErrors: true,
    hooks: mergeHooks(),
    fetch: undefined,
    credentials: undefined
  };
  if (!next) return base;

  return {
    baseUrl: "baseUrl" in next ? next.baseUrl : base.baseUrl,
    headers: mergeHeaderSources(base.headers, next.headers),
    searchParams: mergeSearchSources(base.searchParams, next.searchParams),
    timeout: next.timeout ?? base.timeout,
    signal: "signal" in next ? next.signal : base.signal,
    throwHttpErrors: next.throwHttpErrors ?? base.throwHttpErrors,
    hooks: mergeHooks(
      hooksFromNormalized(base.hooks),
      next.hooks
    ),
    fetch: "fetch" in next ? next.fetch : base.fetch,
    credentials: "credentials" in next ? next.credentials : base.credentials
  };
}

function hooksFromNormalized(n: NormalizedHooks) {
  return {
    beforeRequest: [...n.beforeRequest],
    afterResponse: [...n.afterResponse],
    onError: [...n.onError]
  };
}

function mergeHeaderSources(
  a: HeadersInit_ | undefined,
  b: HeadersInit_ | undefined
): HeadersInit_ | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  // Preserve both by merging into Headers at runtime; return an entries array
  // so downstream merges re-apply deletion semantics correctly.
  const merged = mergeHeaders(undefined, a, b);
  const entries: [string, string][] = [];
  merged.forEach((value, key) => entries.push([key, value]));
  // Propagate explicit deletions (undefined) from b.
  carryDeletions(b, entries);
  return entries;
}

function carryDeletions(source: HeadersInit_, entries: [string, string][]): void {
  if (source instanceof Headers || Array.isArray(source)) return;
  for (const k of Object.keys(source)) {
    if ((source as Record<string, unknown>)[k] === undefined) {
      const canonical = k.toLowerCase();
      const idx = entries.findIndex(([name]) => name.toLowerCase() === canonical);
      if (idx >= 0) entries.splice(idx, 1);
    }
  }
}

function mergeSearchSources(
  a: SearchParamsInit | undefined,
  b: SearchParamsInit | undefined
): SearchParamsInit | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  const combined = new URLSearchParams();
  const aParams = paramsOf(a);
  const bParams = paramsOf(b);
  for (const [k, v] of aParams) combined.append(k, v);
  for (const [k, v] of bParams) combined.append(k, v);
  return combined;
}

function paramsOf(input: SearchParamsInit): URLSearchParams {
  if (input instanceof URLSearchParams) return new URLSearchParams(input);
  if (typeof input === "string") return new URLSearchParams(input);
  const sp = new URLSearchParams();
  for (const key of Object.keys(input)) {
    const value = (input as Record<string, unknown>)[key];
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v === null || v === undefined) continue;
        sp.append(key, String(v));
      }
      continue;
    }
    sp.append(key, String(value));
  }
  return sp;
}

function dispatch<T>(
  resolved: ResolvedOptions,
  method: Method,
  path: string | URL,
  requestOptions: RequestOptions | undefined
): ResponsePromise<T> {
  const perRequestHooks = requestOptions?.hooks;
  const hooks = perRequestHooks
    ? mergeHooks(hooksFromNormalized(resolved.hooks), perRequestHooks)
    : resolved.hooks;

  const throwHttpErrors = requestOptions?.throwHttpErrors ?? resolved.throwHttpErrors;
  const timeoutMs = requestOptions?.timeout ?? resolved.timeout;

  const run = async (): Promise<Response> => {
    let request: Request;
    let timeoutSignal: AbortSignal | undefined;

    try {
      // URL resolution (may throw INVALID_URL before we have a Request; the
      // dummy request inside url.ts satisfies the error invariant).
      const resolvedUrl = resolveUrl(resolved.baseUrl, path);
      const urlWithParams = mergeSearchParams(
        resolvedUrl,
        resolved.searchParams,
        requestOptions?.searchParams
      );

      // Body classification (may throw INVALID_BODY).
      const classified = classifyBody(requestOptions?.body);

      // HEAD and OPTIONS with a body are rejected (row 18).
      if (classified.body !== null && (method === "head" || method === "options")) {
        throw invalidOptions(
          `${method.toUpperCase()} requests must not include a body`,
          new Request(urlWithParams, { method: method.toUpperCase() })
        );
      }

      // Default headers: Accept always; Content-Type only when body is JSON.
      const defaultHeaders: Record<string, string> = { accept: DEFAULT_ACCEPT };
      if (classified.contentType) {
        // Only apply if neither instance nor per-request header is set for it.
        if (
          !hasHeader("content-type", resolved.headers, requestOptions?.headers)
        ) {
          defaultHeaders["content-type"] = classified.contentType;
        }
      }

      const finalHeaders = mergeHeaders(
        defaultHeaders,
        resolved.headers,
        requestOptions?.headers
      );

      // Signal composition.
      const composed = composeSignal(
        timeoutMs,
        resolved.signal,
        requestOptions?.signal
      );
      timeoutSignal = composed.timeoutSignal;

      // Build the Request. ReadableStream bodies on Node need `duplex: "half"`;
      // callers opt into that explicitly through RequestOptions.
      const init: RequestInit & { duplex?: "half" } = {
        method: method.toUpperCase(),
        headers: finalHeaders,
        body: classified.body,
        ...(composed.signal ? { signal: composed.signal } : {}),
        ...(requestOptions?.duplex ? { duplex: requestOptions.duplex } : {}),
        ...(resolved.credentials ? { credentials: resolved.credentials } : {})
      };

      request = new Request(urlWithParams, init);
    } catch (err) {
      if (err instanceof FetchyError) {
        await runOnError(hooks.onError, err.request, err);
        throw err;
      }
      const fallbackRequest = new Request("http://invalid.fetchy.local/", {
        method: method.toUpperCase()
      });
      const normalized = normalizeError(err, fallbackRequest, undefined, 0);
      await runOnError(hooks.onError, fallbackRequest, normalized);
      throw normalized;
    }

    // Pipeline: beforeRequest → fetch → afterResponse → throw-on-error.
    try {
      // If any signal is already aborted, short-circuit without invoking fetch
      // (row 22). `throwIfAborted` surfaces a DOMException we normalize.
      try {
        requestOptions?.signal?.throwIfAborted();
        resolved.signal?.throwIfAborted();
      } catch (abortReason) {
        throw abortReason;
      }

      request = await runBeforeRequest(hooks.beforeRequest, request);

      const fetchImpl = resolved.fetch ?? globalThis.fetch;
      if (typeof fetchImpl !== "function") {
        throw invalidOptions(
          "No fetch implementation available. Pass options.fetch or upgrade your runtime.",
          request
        );
      }

      let response = await fetchImpl(request);
      response = await runAfterResponse(hooks.afterResponse, request, response);

      if (!response.ok && throwHttpErrors) {
        throw new HttpError(request, response);
      }

      return response;
    } catch (err) {
      const normalized =
        err instanceof FetchyError
          ? err
          : normalizeError(err, request, timeoutSignal, timeoutMs);
      await runOnError(hooks.onError, request, normalized);
      throw normalized;
    }
  };

  return createResponsePromise<T>(run);
}

function buildInstance(resolved: ResolvedOptions): FetchyInstance {
  const method = <T>(
    verb: Method,
    path: string | URL,
    options?: RequestOptions
  ): ResponsePromise<T> => dispatch<T>(resolved, verb, path, options);

  return {
    get: (p, o) => method("get", p, o),
    post: (p, o) => method("post", p, o),
    put: (p, o) => method("put", p, o),
    patch: (p, o) => method("patch", p, o),
    delete: (p, o) => method("delete", p, o),
    head: (p, o) => method<never>("head", p, o),
    options: (p, o) => method<never>("options", p, o),
    extend: (opts) => buildInstance(resolveOptions(resolved, opts))
  };
}

export function createFetchy(options?: FetchyOptions): FetchyInstance {
  return buildInstance(resolveOptions(undefined, options));
}
