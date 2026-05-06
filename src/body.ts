import { invalidBody } from "./errors.js";
import type { BodyInit_ } from "./types.js";

export interface ClassifiedBody {
  /** The value to pass to `fetch` as `init.body`. */
  body: BodyInit | null;
  /** If set, the default Content-Type to use (user overrides still win). */
  contentType?: string;
}

function dummyRequest(): Request {
  return new Request("http://invalid.fetchy.local/");
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Decide how to send the body (§5.4). Rejects class instances (Date, Map,
 * custom classes) — those produce surprising `JSON.stringify` output — with
 * `INVALID_BODY`. Platform types (Blob, FormData, ArrayBuffer, etc.) are
 * passed through.
 */
export function classifyBody(input: BodyInit_ | undefined): ClassifiedBody {
  if (input === undefined || input === null) return { body: null };

  if (typeof input === "string") return { body: input };

  if (input instanceof ArrayBuffer) return { body: input };
  if (ArrayBuffer.isView(input as unknown as ArrayBufferView)) {
    return { body: input as unknown as BodyInit };
  }
  if (typeof Blob !== "undefined" && input instanceof Blob) return { body: input };
  if (typeof FormData !== "undefined" && input instanceof FormData) return { body: input };
  if (input instanceof URLSearchParams) return { body: input };

  // ReadableStream pass-through. `ReadableStream` check deliberately uses
  // `typeof` rather than a deep duck-type so Undici/Node streams that look
  // like the web stream still work when the runtime exposes the global.
  if (typeof ReadableStream !== "undefined" && input instanceof ReadableStream) {
    return { body: input };
  }

  if (Array.isArray(input)) {
    return { body: JSON.stringify(input), contentType: "application/json" };
  }

  if (typeof input === "object" && isPlainObject(input)) {
    return {
      body: JSON.stringify(input),
      contentType: "application/json"
    };
  }

  throw invalidBody(
    "Request body must be a string, ArrayBuffer, Blob, FormData, URLSearchParams, ReadableStream, plain object, or array. Class instances are not auto-serialized.",
    dummyRequest()
  );
}
