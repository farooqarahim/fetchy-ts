import { invalidUrl } from "./errors.js";
import type { SearchParamsInit } from "./types.js";

const ABSOLUTE_URL = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Placeholder `Request` for errors that occur before a real request exists. */
function dummyRequest(): Request {
  return new Request("http://invalid.fetchy.local/");
}

export function isAbsoluteUrl(path: string | URL): boolean {
  if (path instanceof URL) return true;
  return ABSOLUTE_URL.test(path);
}

/**
 * Resolve `baseUrl` + `path` into a concrete URL. Joining rules (§5.1):
 *  - exactly one `/` between base and path;
 *  - absolute `path` ignores baseUrl;
 *  - URL object is treated as absolute;
 *  - missing baseUrl with relative path throws `INVALID_URL`.
 */
export function resolveUrl(baseUrl: string | URL | undefined, path: string | URL): URL {
  if (path instanceof URL) return new URL(path.toString());

  if (isAbsoluteUrl(path)) {
    try {
      return new URL(path);
    } catch {
      throw invalidUrl(`Invalid URL: ${path}`, dummyRequest());
    }
  }

  if (baseUrl === undefined) {
    throw invalidUrl(
      `Cannot resolve relative path "${path}" without a baseUrl`,
      dummyRequest()
    );
  }

  const baseStr = baseUrl instanceof URL ? baseUrl.toString() : baseUrl;
  const trimmedBase = baseStr.replace(/\/+$/, "");
  const trimmedPath = String(path).replace(/^\/+/, "");
  const joined = trimmedBase + "/" + trimmedPath;

  try {
    return new URL(joined);
  } catch {
    throw invalidUrl(`Invalid URL: ${joined}`, dummyRequest());
  }
}

function appendValue(sp: URLSearchParams, key: string, value: unknown): void {
  if (value === null || value === undefined) return;

  if (Array.isArray(value)) {
    for (const v of value) appendValue(sp, key, v);
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw invalidUrl(
        `searchParams value for "${key}" must be a finite number`,
        dummyRequest()
      );
    }
    sp.append(key, String(value));
    return;
  }

  if (typeof value === "boolean") {
    sp.append(key, value ? "true" : "false");
    return;
  }

  if (typeof value === "string") {
    sp.append(key, value);
    return;
  }

  throw invalidUrl(`searchParams value for "${key}" has unsupported type`, dummyRequest());
}

/**
 * Normalize user-supplied searchParams into a fresh `URLSearchParams`.
 * Does not mutate the input. `undefined` / `null` values are skipped so
 * `{ q: undefined }` produces no `q=` key at all (row 8).
 */
export function toSearchParams(input: SearchParamsInit | undefined): URLSearchParams {
  if (input === undefined) return new URLSearchParams();
  if (input instanceof URLSearchParams) return new URLSearchParams(input);
  if (typeof input === "string") return new URLSearchParams(input);

  const sp = new URLSearchParams();
  for (const key of Object.keys(input)) {
    appendValue(sp, key, input[key]);
  }
  return sp;
}

/**
 * Merge an existing URL's query with instance-level + per-request params.
 * Later values override earlier ones per-key (§5.1 step 4).
 */
export function mergeSearchParams(
  url: URL,
  instanceParams: SearchParamsInit | undefined,
  requestParams: SearchParamsInit | undefined
): URL {
  const inst = toSearchParams(instanceParams);
  const req = toSearchParams(requestParams);
  if (inst.size === 0 && req.size === 0) return url;

  const out = new URL(url.toString());
  // URL already contains any query baked into `path`; we append in order:
  // instance → per-request. No key is removed first, so both existing and new
  // values co-exist — callers who want to replace use the same key.
  for (const [k, v] of inst) out.searchParams.append(k, v);
  for (const [k, v] of req) out.searchParams.append(k, v);
  return out;
}
