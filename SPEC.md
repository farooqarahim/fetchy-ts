# fetchy-ts — Condensed Spec

> This file is the contributor-facing summary, targeted at ≤ 600 lines.

## 1. Overview

`fetchy-ts` is an edge-first typed wrapper over platform `fetch`. It adds a base
URL, default headers, timeout, hooks, and throw-on-HTTP-error semantics.
Retries and SSE are separate tree-shakeable modules.

Core principles:

- Platform `fetch` is the hot path; `fetchy-ts` wraps, never replaces.
- Edge-first: Cloudflare Workers, Deno, Bun are first-class.
- Zero runtime dependencies.
- No polyfills — the runtime matrix defines the floor.
- Named exports only; tree-shakeable.
- Throw on HTTP errors by default.
- Explicit body parsing (awaiting resolves to `Response`).
- Hooks, not interceptors. Three hooks, no pipeline.

## 2. Public API

- `createFetchy(options?: FetchyOptions): FetchyInstance`
- Seven methods per instance: `get`, `post`, `put`, `patch`, `delete`,
  `head`, `options`.
- `instance.extend(options)` returns a new instance with merged options.
- `ResponsePromise<T>` extends `Promise<Response>` and adds `.json() /
  .text() / .blob() / .arrayBuffer() / .formData()`.

See [README.md](./README.md) for worked examples.

## 3. URL resolution

1. If `path` is absolute (`^[a-z][a-z0-9+.-]*://`) or a `URL`, ignore
   `baseUrl`.
2. Otherwise join `baseUrl` + `"/"` + `path`, stripping duplicate slashes.
3. If `baseUrl` is missing and `path` is relative, throw `INVALID_URL`.
4. `searchParams`: existing query → instance params → per-request params
   (later values override). `undefined` / `null` are skipped; `NaN` and
   `Infinity` throw `INVALID_URL`.

## 4. Headers

Merge order: default `Accept` → auto `Content-Type` (when the body is a plain
object or array) → instance → per-request. Names are case-insensitive.
`undefined` deletes. Array values join with `", "`.

## 5. Body

| Input                                | Behaviour                              |
| ------------------------------------ | -------------------------------------- |
| `null` / `undefined`                 | no body                                |
| `string`                             | pass through; no auto Content-Type     |
| plain object / array                 | JSON-stringify; auto JSON Content-Type |
| `Blob` / `FormData` / `URLSearchParams` | pass through; platform sets Content-Type |
| `ArrayBuffer` / `ReadableStream`     | pass through                           |
| class instance (Date, Map, …)        | throw `INVALID_BODY`                   |

Node requires `duplex: "half"` when a `ReadableStream` is used as a request
body. Pass it in `RequestOptions`; runtimes that do not need it ignore it.

## 6. Signals and timeout

`AbortSignal.any([timeoutSignal?, instanceSignal?, requestSignal?])`. Timeout
origin → `TimeoutError`; any other abort → `AbortError`. No polyfill for
`AbortSignal.any`.

## 7. Errors

Four classes, all extending `FetchyError`:

- `HttpError` — `.status`, `.response` (unconsumed).
- `TimeoutError` — `.timeoutMs`.
- `NetworkError` — `.cause` preserves the original error.
- `AbortError` — user cancelled.

Stable `FetchyErrorCode` union: `INVALID_URL`, `INVALID_BODY`, `HTTP_ERROR`,
`TIMEOUT`, `NETWORK_ERROR`, `ABORTED`, `INVALID_OPTIONS`.

### Redaction

Query strings, request headers, request bodies, response headers, and
response bodies never appear in `error.message` or `error.stack`. See
[SECURITY.md](./SECURITY.md).

## 8. Hooks

- `beforeRequest(request) → Request | void`
- `afterResponse(request, response) → Response | void`
- `onError(request, error) → void` (observability only; cannot swallow)

`extend()` concatenates hooks additively (parent first).

## 9. Retry module (`@farooqarahim/fetchy-ts/retry`)

```ts
withRetry(instance, { attempts, methods, statusCodes, backoff,
  initialDelay, maxDelay, jitter, respectRetryAfter, retryOnNetworkError,
  retryOnTimeout, onRetry });
```

Defaults: 3 attempts, exponential backoff, 300 ms initial, 10 s max,
30 % jitter, `Retry-After` respected, methods
`GET/HEAD/OPTIONS/PUT/DELETE`, status codes `408/425/429/500/502/503/504`.

`AbortError` is never retried.

## 10. SSE module (`@farooqarahim/fetchy-ts/sse`)

```ts
for await (const event of sse(instance, path, options?)) { ... }
```

`event: { id?, event?, data, retry? }`. Comments (lines starting with `:`)
are ignored. `data:` lines join with `\n`. Handles `\n`, `\r\n`, and `\r`
line endings. No auto-reconnect in v1.

## 11. Runtime matrix

Node 20+, Bun 1.1+, Deno 1.40+, Cloudflare Workers (recent), Chrome 103+,
Safari 16.4+, Firefox 116+. React Native is best-effort.

Required: `fetch`, `Request`, `Response`, `Headers`, `URL`,
`URLSearchParams`, `AbortController`, `AbortSignal.timeout()`,
`AbortSignal.any()`, `TextDecoder`, `ReadableStream`.

## 12. Bundle-size budgets

| Entry point                              | Budget |
| ---------------------------------------- | -----: |
| `./` core                                | 3.5 KB |
| tree-shaken `createFetchy + HttpError`   | 3.5 KB |
| `./retry`                                | 1.3 KB |
| `./sse`                                  | 1.5 KB |

Enforced by `size-limit` in CI; regressions fail the build.

## 13. Testing

- Unit tests for `url`, `headers`, `body`, `timeout`, `errors`,
  `response-promise`, `hooks`, SSE parser, retry backoff.
- Integration: `createFetchy` with a fixture fetch covers all 40 edge cases.
  Each test is commented `// edge case #N`.
  `scripts/verify-edge-case-coverage.mjs` greps for all 40 markers.
- Redaction: `test/redaction.test.ts` encodes the four §9.7 invariants under
  `fast-check`.
- Property: `test/property.test.ts` locks 8 invariants (URL join, header
  merge, body classification, backoff monotonicity, SSE parser across line
  endings).
- Types: `test/inference.test-d.ts` locks the five §10.7 forms under
  `tsc --noEmit --project tsconfig.type-tests.json`.
- Performance: `scripts/verify-performance-budget.mjs` enforces the factory
  and per-request hot-path budgets against built `dist` artifacts.
- Runtime compat: `test/compatibility/{node,bun,deno,workers}.test.ts`.

## 14. Build order (for contributors)

Config → types → errors → url → headers → body → timeout →
response-promise → hooks → fetchy → redaction tests → edge-case script →
index → extend → SSE parser → SSE integration → retry → property tests →
compat tests → examples → bench → docs → publish.
