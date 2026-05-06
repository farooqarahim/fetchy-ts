# Security Policy

## Supported versions

Only the latest minor release line receives security updates. Pre-1.0, minor
versions may break; please keep up to date.

## Reporting a vulnerability

Email **security@fetchy.dev** with details (affected version, reproduction,
suggested severity). Expect an acknowledgement within **3 business days** and
a status update within **7 business days**. Please do not open public GitHub
issues for security reports.

If the vulnerability affects a release, we will coordinate a private fix and
publish a GitHub Security Advisory with the CVE.

## Redaction contract (reproduces §9.7 of SPEC.md)

`fetchy-ts`'s error types deliberately limit what lands in `error.message` and
`error.stack` so tokens passed in query strings or headers do not leak into
logs. The table below is binding — any path by which these prohibited values
end up in `error.message` or `error.stack` is a security bug.

| Field                    | In `message`?                 | In `error.<prop>`?                | Notes |
| ------------------------ | ----------------------------- | --------------------------------- | ----- |
| HTTP method              | yes                           | `error.request.method`            | Fixed small set. |
| URL scheme + host + path | yes                           | `error.request.url` (full)        | Query string stripped from `message`. |
| Query string             | **no**                        | `error.request.url` (full)        | Opt in by reading `error.request.url` directly. |
| Request headers          | **no**                        | `error.request.headers`           | Never interpolated into a message. |
| Request body             | **no**                        | `error.request` (unconsumed)      | Never read at error time. |
| Response status code     | yes (for `HttpError`)         | `error.response.status`           | |
| Response headers         | **no**                        | `error.response.headers`          | |
| Response body            | **no**                        | `error.response` (unconsumed)     | Caller `.clone()` as needed. |
| Timeout value (ms)       | yes (for `TimeoutError`)      | `error.timeoutMs`                 | Integer, not sensitive. |
| Hook names / code paths  | **no**                        | —                                 | Internal. |
| `.cause` chain contents  | **no**                        | `error.cause`                     | Preserved verbatim but never stringified into `message`. |

### Invariants enforced by tests

`test/redaction.test.ts` asserts, under `fast-check`:

1. No randomly-generated query string ever appears in `err.message` or `err.stack`.
2. No randomly-generated request header value appears in `err.message`.
3. `error.request` on every `FetchyError` subclass is an unconsumed `Request`
   (`bodyUsed === false`).
4. `error.response` on `HttpError` is an unconsumed `Response`
   (`bodyUsed === false`).

### Caller responsibilities

- Logging with a generic serializer will include `error.request.url`
  (**with** its query string). If your log sink does not support structured
  fields, use the `serializeError` reference helper in `examples/logging/`.
- Secrets embedded in URL **paths** (not just query) are your responsibility
  to redact. `fetchy-ts` does not attempt to detect secrets in paths.

## Dependency hygiene

`fetchy-ts` ships with **zero runtime dependencies**. Dev dependencies are
pinned via the lockfile and scanned by Dependabot. Releases are signed with
Sigstore via `npm publish --provenance`.
