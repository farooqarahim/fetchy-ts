import type { FetchyInstance, RequestOptions } from "../types.js";
import { parseSse, type SseEvent } from "./parser.js";

/**
 * Open an SSE stream via a fetchy instance and yield parsed events.
 *
 * The iterator does not reconnect (§7.4). If the caller `break`s out of the
 * `for await` loop early, the underlying reader is cancelled by the parser's
 * `finally` block.
 */
export function sse(
  instance: FetchyInstance,
  path: string | URL,
  options?: RequestOptions
): AsyncIterable<SseEvent> {
  const perRequestOptions: RequestOptions = {
    ...options,
    headers: mergeAcceptHeader(options?.headers)
  };

  return {
    [Symbol.asyncIterator]: async function* () {
      const response = await instance.get(path, perRequestOptions);
      if (!response.ok) {
        // If the instance was configured with throwHttpErrors: false, we do not
        // re-throw. Iteration yields nothing.
        return;
      }
      if (!response.body) return;
      yield* parseSse(response.body);
    }
  };
}

function mergeAcceptHeader(source: RequestOptions["headers"] | undefined): NonNullable<RequestOptions["headers"]> {
  if (source === undefined) {
    return { accept: "text/event-stream" };
  }
  if (source instanceof Headers) {
    const clone = new Headers(source);
    if (!clone.has("accept")) clone.set("accept", "text/event-stream");
    return clone;
  }
  if (Array.isArray(source)) {
    const hasAccept = source.some(
      (pair) => Array.isArray(pair) && pair[0]?.toLowerCase() === "accept"
    );
    return hasAccept ? source : [...source, ["accept", "text/event-stream"]];
  }
  const hasAccept = Object.keys(source).some((k) => k.toLowerCase() === "accept");
  return hasAccept ? source : { ...source, accept: "text/event-stream" };
}

export type { SseEvent } from "./parser.js";
export { parseSse, parseEventBlock } from "./parser.js";
