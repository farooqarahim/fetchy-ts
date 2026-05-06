# Contributing to fetchy-ts

Thanks for your interest. `fetchy-ts`'s value comes from staying tiny and
focused, so this guide is about protecting that.

## Code of Conduct

By participating, you agree to follow our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Local development

```bash
npm install
npm run test          # run all Vitest tests
npm run test:types    # run tsc for *.test-d.ts
npm run size          # enforce bundle budgets
npm run lint          # eslint
npm run typecheck     # tsc --noEmit
npm run build         # tsup
npm run verify:performance # enforce hot-path budgets against dist
npm run audit         # dependency security audit
npm run ci            # everything above
```

Node 20+ is required.

## Before pushing

At minimum, run:

```bash
npm run typecheck && npm run lint && npm run test && npm run size
```

CI re-runs these plus `npm run verify:edge-cases` (see below),
`npm run verify:no-deps`, `npm run verify:performance`, `npm run test:types`,
`npm run audit`, and the runtime compatibility matrix.

## PR conventions

- One change per PR. Large refactors are split into reviewable chunks.
- Public surface changes **require** a Changeset. Run `npx changeset`, pick
  the bump type, and commit the generated markdown file under `.changeset/`.
- Follow the spec. If the change contradicts `SPEC.md`, update it in the same
  PR and flag it in the description.

## Adding an edge case (§11)

Every documented edge-case behavior has a traceability marker:

1. Add or update the behavior in `SPEC.md` as needed.
2. Write a test commented `// edge case #N` (or with `edge case #N` in the
   test title). The script `scripts/verify-edge-case-coverage.mjs` greps for
   `edge case #N\b` across `test/**/*.ts`.
3. Run `npm run verify:edge-cases` — it fails if any row is missing.
4. Run `npx changeset` to describe the change.

## Adding an error code

1. Update the `FetchyErrorCode` union in `src/types.ts`.
2. Update the error message table in `SPEC.md` §7.
3. Update the redaction table in `SECURITY.md` if the new code exposes
   anything new.
4. Add a unit test asserting the code is emitted for the intended
   triggering path.
5. Add a Changeset (bump is **minor** because the union widens).

## Performance

The hot path is the code between `api.<verb>(path, opts)` and the underlying
`fetch(request)` call. Forbidden operations on the hot path (enforced by
ESLint where possible):

- Runtime `new RegExp(...)` — compile at module load.
- `JSON.parse` on anything other than the response body.
- `structuredClone` / deep copy of options.
- `try / catch` around non-throwing normal control flow.
- `console.*`, `performance.now()` in shipped builds.
- Allocating more than one `URL`, two `Headers`, or one `Request` per call.

## Tree-shakeability

- `src/retry/` may only import `../types.js` and `../response-promise.js`.
- `src/sse/` may only import `../types.js` and its local parser modules.
- Neither entry point may import from `src/fetchy.ts`, `src/body.ts`,
  `src/headers.ts`, or `src/url.ts`. ESLint `no-restricted-imports` enforces
  this.
- Keep `sideEffects: false` in `package.json`. Don't introduce top-level
  side effects.

## Security

Any path by which a request body, request header, response body, or query
string ends up in `error.message` / `error.stack` is a **security bug**.
See [SECURITY.md](./SECURITY.md).

## License

By contributing, you agree that your contributions will be licensed under
the [MIT License](./LICENSE).
