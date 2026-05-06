/**
 * A minimal factory for building a `fetch` implementation backed by a handler
 * function. Integration tests use this to drive the `createFetchy` pipeline
 * without hitting the network.
 */

export interface MockFetchCall {
  request: Request;
  url: string;
  method: string;
}

export interface MockFetch {
  (input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  calls: MockFetchCall[];
}

export function mockFetch(
  handler: (req: Request) => Response | Promise<Response>
): MockFetch {
  const calls: MockFetchCall[] = [];
  const fn = ((input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push({ request: req, url: req.url, method: req.method });
    return Promise.resolve(handler(req));
  }) as MockFetch;
  fn.calls = calls;
  return fn;
}

export function jsonResponse(body: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { ...init, headers });
}

export function textResponse(body: string, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  if (!headers.has("content-type")) headers.set("content-type", "text/plain");
  return new Response(body, { ...init, headers });
}
