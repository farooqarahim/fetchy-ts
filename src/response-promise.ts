import type { ResponsePromise } from "./types.js";

/**
 * Build a `ResponsePromise` from a lazy fetch. The body is read once into an
 * `ArrayBuffer` on the first parse-method call and cached so subsequent parse
 * calls decode from the buffer (§5.8).
 *
 * Awaiting the returned object resolves to the raw `Response`. If the body has
 * already been buffered, `response.bodyUsed` will be `true` — callers who need
 * streaming must await first, before calling any parse method (§11 row 26).
 */
export function createResponsePromise<T>(
  doFetch: () => Promise<Response>
): ResponsePromise<T> {
  let responsePromise: Promise<Response> | undefined;
  let bufferPromise: Promise<{ response: Response; buffer: ArrayBuffer }> | undefined;

  const getResponse = (): Promise<Response> => {
    responsePromise ??= doFetch();
    return responsePromise;
  };

  const getBuffered = (): Promise<{ response: Response; buffer: ArrayBuffer }> => {
    bufferPromise ??= (async () => {
      const response = await getResponse();
      if (response.status === 204 || response.status === 205) {
        return { response, buffer: new ArrayBuffer(0) };
      }
      const buffer = await response.arrayBuffer();
      return { response, buffer };
    })();
    return bufferPromise;
  };

  const base: Promise<Response> = getResponse();
  const p = Object.assign(base, {
    json: async (): Promise<T> => {
      const { response, buffer } = await getBuffered();
      if (response.status === 204 || response.status === 205) {
        return undefined as T;
      }
      return JSON.parse(new TextDecoder().decode(buffer)) as T;
    },
    text: async (): Promise<string> => {
      const { buffer } = await getBuffered();
      return new TextDecoder().decode(buffer);
    },
    blob: async (): Promise<Blob> => {
      const { response, buffer } = await getBuffered();
      return new Blob([buffer], { type: response.headers.get("content-type") ?? "" });
    },
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      const { buffer } = await getBuffered();
      return buffer.slice(0);
    },
    formData: async (): Promise<FormData> => {
      const { response, buffer } = await getBuffered();
      return new Response(buffer, { headers: response.headers }).formData();
    }
  });

  return p as ResponsePromise<T>;
}
