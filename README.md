# fetchy-ts

**Edge-first typed fetch pipeline.**

[![npm version](https://img.shields.io/npm/v/@farooqarahim/fetchy-ts.svg)](https://www.npmjs.com/package/@farooqarahim/fetchy-ts)
[![CI](https://github.com/farooqarahim/fetchy-ts/actions/workflows/ci.yml/badge.svg)](https://github.com/farooqarahim/fetchy-ts/actions/workflows/ci.yml)
[![OSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/farooqarahim/fetchy-ts/badge)](https://securityscorecards.dev/viewer/?uri=github.com/farooqarahim/fetchy-ts)
[![Bundle size](https://img.shields.io/bundlephobia/minzip/@farooqarahim/fetchy-ts)](https://bundlephobia.com/package/@farooqarahim/fetchy-ts)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Why

Platform `fetch` leaves too much to the caller: prepending a base URL, merging
default headers, serializing JSON, wiring timeouts, throwing on HTTP errors.
`fetchy-ts` is a tiny typed wrapper that handles those concerns within a 3.5 KB
min+gzip core budget and moves retries and SSE to separate tree-shakeable entry
points so you only pay for what you import.

## Install

```bash
npm install @farooqarahim/fetchy-ts
```

Requires Node 20+, Bun 1.1+, Deno 1.40+, Cloudflare Workers (recent),
Chrome 103+, Safari 16.4+, Firefox 116+. See [Runtime support](#runtime-support).

## Quick example

```ts
import { createFetchy, HttpError } from "@farooqarahim/fetchy-ts";

interface User { id: string; email: string; }

const api = createFetchy({
  baseUrl: "https://api.example.com",
  headers: { authorization: "Bearer t" },
  timeout: 5_000
});

try {
  const user = await api.get<User>("/users/42").json();
} catch (err) {
  if (err instanceof HttpError) {
    // err.status, err.response, err.request all available.
  }
}
```

## API

### `createFetchy(options?: FetchyOptions): FetchyInstance`

`FetchyOptions` are documented in [SPEC.md §4.2](./SPEC.md). All fields
optional. Every instance is explicit — there is no global state.

### Seven HTTP methods

```ts
api.get<T>(path, options?)
api.post<T>(path, options?)
api.put<T>(path, options?)
api.patch<T>(path, options?)
api.delete<T>(path, options?)
api.head(path, options?)      // ResponsePromise<never>
api.options(path, options?)   // ResponsePromise<never>
```

### `ResponsePromise<T>`

Awaiting returns the raw `Response`. Body parsing is explicit:

```ts
await api.get<User>("/u/42");           // Response
await api.get<User>("/u/42").json();    // User
await api.get<User>("/u/42").text();    // string
await api.get<User>("/u/42").blob();    // Blob
await api.get<User>("/u/42").arrayBuffer();  // ArrayBuffer
await api.get<User>("/u/42").formData();     // FormData
```

The body is read once into an `ArrayBuffer` and cached, so `.json()` followed
by `.text()` both succeed. See [Body buffering](#body-buffering).

### `extend(options)`

Returns a new instance with options merged over the current ones. `baseUrl`,
`timeout`, `fetch`, `credentials`, `signal`, and `throwHttpErrors` are
replaced; `headers` and `searchParams` are merged per-key; `hooks` are
concatenated additively (parent runs first).

## Errors

Four discriminable subclasses, all extending `FetchyError`:

```ts
import { FetchyError, HttpError, TimeoutError, NetworkError, AbortError } from "@farooqarahim/fetchy-ts";

try {
  await api.get("/x");
} catch (err) {
  if (err instanceof HttpError) { /* err.status, err.response (unconsumed) */ }
  else if (err instanceof TimeoutError) { /* err.timeoutMs */ }
  else if (err instanceof NetworkError) { /* err.cause is the original TypeError */ }
  else if (err instanceof AbortError) { /* user cancelled */ }
}
```

`HttpError.response` is unconsumed — `.clone()` it yourself if you want to
read the body. Every `FetchyError` carries an unconsumed `err.request`. See
[SPEC.md §9](./SPEC.md) and [SECURITY.md](./SECURITY.md) for the redaction
contract (query strings, headers, and bodies never appear in error messages).

## Hooks

```ts
const api = createFetchy({
  baseUrl: "https://api.example.com",
  hooks: {
    beforeRequest: [(req) => { /* mutate or return a new Request */ }],
    afterResponse: [(req, res) => { /* return a new Response or void */ }],
    onError: [(req, err) => { /* log, never throw */ }]
  }
});
```

Token-refresh example (`afterResponse` detects 401, refreshes, retries):

```ts
const api = createFetchy({
  baseUrl,
  hooks: {
    afterResponse: [
      async (request, response) => {
        if (response.status !== 401) return;
        const token = await refreshToken();
        const retried = await fetch(new Request(request, {
          headers: { ...Object.fromEntries(request.headers), authorization: `Bearer ${token}` }
        }));
        return retried;
      }
    ]
  }
});
```

## Retries

Tree-shakeable:

```ts
import { createFetchy } from "@farooqarahim/fetchy-ts";
import { withRetry } from "@farooqarahim/fetchy-ts/retry";

const api = withRetry(createFetchy({ baseUrl }), {
  attempts: 3,
  backoff: "exponential",
  respectRetryAfter: true
});
```

`AbortError` is never retried. Methods and status codes are configurable. See
[SPEC.md §6](./SPEC.md).

## SSE

Tree-shakeable async iterator:

```ts
import { createFetchy } from "@farooqarahim/fetchy-ts";
import { sse } from "@farooqarahim/fetchy-ts/sse";

const api = createFetchy({ baseUrl });

for await (const event of sse(api, "/chat/stream")) {
  if (event.event === "done") break;
  process.stdout.write(event.data);
}
```

The iterator does not reconnect. Cancel by `break`ing the `for await` — the
underlying reader is cancelled automatically.

## Runtime support

| Runtime              | Supported | Minimum          |
| -------------------- | :-------: | ---------------- |
| Browser              | yes       | Chrome 103, Safari 16.4, Firefox 116 |
| Node                 | yes       | 20               |
| Bun                  | yes       | 1.1              |
| Deno                 | yes       | 1.40             |
| Cloudflare Workers   | yes       | recent           |
| React Native         | best-effort | —              |

`AbortSignal.any`, `AbortSignal.timeout`, `TextDecoder`, and `ReadableStream`
are required. `fetchy-ts` polyfills nothing.

## Body buffering

Parse methods buffer the response body into an `ArrayBuffer` so `.json()` and
`.text()` can both succeed. For true streaming (multi-MB downloads),
**await the `Response` first**, then read `.body` yourself:

```ts
const res = await api.get("/large-download");
for await (const chunk of res.body!) {
  // process incrementally
}
// Don't call res.json() / res.text() after this — body has been consumed.
```

For request bodies backed by a `ReadableStream` on Node, pass
`duplex: "half"` in the request options:

```ts
await api.post("/upload", {
  body: readableStream,
  duplex: "half"
});
```

## Non-goals

`fetchy-ts` does **not**:

- Provide an HTTP framework (routing, middleware, server).
- Ship an XHR backend.
- Expose a request/response transformation pipeline beyond the three hooks.
- Auto-serialize class instances (`Date`, `Map`, custom classes) — pre-serialize yourself.
- Maintain any global state. Every instance is explicit.
- Polyfill any platform primitive.
- Build multipart forms; pass `FormData` yourself.
- Manage cookies or proxy configuration.
- Retry in core (separate `@farooqarahim/fetchy-ts/retry` entry point).
- Auto-reconnect SSE in v1.
- Cache responses or deduplicate in-flight requests.
- Validate responses against a schema (pair with `microvalid`, Zod, Valibot, etc.).

## Comparison

| Library   | Core size | Edge-first | Retries        | SSE           | Errors throw | Deps |
| --------- | --------: | ---------- | -------------- | ------------- | ------------ | ---- |
| fetchy-ts | ~3.2 KB   | yes        | separate entry | separate entry | yes (default) | zero |
| ky        | ~4 KB     | yes        | built-in       | no            | yes (default) | zero |
| redaxios  | ~0.8 KB   | yes        | no             | no            | yes          | zero |
| axios     | ~13 KB    | partial    | built-in       | no            | yes          | some |
| wretch    | ~2 KB     | yes        | plugin         | no            | partial      | zero |
| ofetch    | ~3 KB     | yes        | built-in       | no            | yes          | zero |

## Security

See [SECURITY.md](./SECURITY.md) for the redaction contract, reporting
process, and response SLA.

## License

MIT.
