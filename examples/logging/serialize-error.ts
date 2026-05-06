import type { FetchyError, HttpError, TimeoutError } from "@farooqarahim/fetchy-ts";

/**
 * Reference implementation of a safe error serializer for fetchy errors.
 *
 * Honours the §9.7 redaction table:
 *   - method, scheme+host+path, status code, timeout ms  → emitted
 *   - query string, request headers, request body        → never emitted
 *   - response headers and body                           → never emitted
 *
 * The shape returned here is intentionally string-sink friendly: a call to
 * `JSON.stringify(serializeError(err))` produces output that is safe to
 * forward to logging pipelines that do not support structured fields.
 */

interface SerializedFetchyError {
  name: string;
  code: string;
  method: string;
  url: string;
  status?: number;
  timeoutMs?: number;
  message: string;
}

export function serializeError(err: FetchyError): SerializedFetchyError {
  const url = redactUrl(err.request.url);
  const out: SerializedFetchyError = {
    name: err.name,
    code: err.code,
    method: err.request.method.toUpperCase(),
    url,
    message: err.message
  };
  if (err.name === "HttpError") out.status = (err as HttpError).status;
  if (err.name === "TimeoutError") out.timeoutMs = (err as TimeoutError).timeoutMs;
  return out;
}

function redactUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return raw.split("?")[0] ?? raw;
  }
}
