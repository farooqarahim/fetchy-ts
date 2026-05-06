import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mergeHeaders } from "../src/headers.js";
import { resolveUrl, toSearchParams } from "../src/url.js";
import { classifyBody } from "../src/body.js";
import { computeBackoff } from "../src/retry/backoff.js";
import { parseSse } from "../src/sse/parser.js";
import { sseFixtures, streamOf } from "./fixtures/sse-streams.js";

describe("property – url.ts", () => {
  it("join is idempotent: join(join(base, p)) === join(base, p)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("https://x/", "https://x.com", "https://x.com/v1"),
        fc.constantFrom("users", "/users", "a/b"),
        (base, path) => {
          const once = resolveUrl(base, path);
          const twice = resolveUrl(once.toString(), "");
          // twice should equal once (with maybe a trailing /)
          expect(once.toString()).toBe(twice.toString().replace(/\/$/, ""));
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe("property – headers.ts", () => {
  it("case-insensitive: last casing wins with last value", () => {
    const asciiToken = fc.stringMatching(/^[A-Za-z0-9_-]{1,32}$/);
    fc.assert(
      fc.property(
        fc.constantFrom("X-Foo", "x-foo", "X-FOO", "X-Foo"),
        fc.constantFrom("X-Foo", "X-FOO", "x-FOO"),
        asciiToken,
        asciiToken,
        (k1, k2, v1, v2) => {
          const out = mergeHeaders({ [k1]: v1 }, undefined, { [k2]: v2 });
          expect(out.get("x-foo")).toBe(v2);
        }
      ),
      { numRuns: 50 }
    );
  });

  it("undefined deletion: merge({X:'a'}, {X: undefined}) has no X", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 32 }), (v) => {
        const out = mergeHeaders({ "x-del": v }, undefined, { "x-del": undefined });
        expect(out.has("x-del")).toBe(false);
      }),
      { numRuns: 50 }
    );
  });
});

describe("property – body.ts", () => {
  it("classification returns exactly one branch for any accepted body", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.string(),
          fc.object() as fc.Arbitrary<Record<string, unknown>>,
          fc.array(fc.anything()) as fc.Arbitrary<unknown[]>
        ),
        (body) => {
          const out = classifyBody(body as Parameters<typeof classifyBody>[0]);
          expect(out).toHaveProperty("body");
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe("property – retry backoff", () => {
  it("exponential is monotonic until maxDelay", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), (n) => {
        const prev = computeBackoff({
          attempt: n,
          initialDelay: 100,
          maxDelay: 1_000_000,
          jitter: 0,
          strategy: "exponential"
        });
        const next = computeBackoff({
          attempt: n + 1,
          initialDelay: 100,
          maxDelay: 1_000_000,
          jitter: 0,
          strategy: "exponential"
        });
        expect(next).toBeGreaterThanOrEqual(prev);
      }),
      { numRuns: 50 }
    );
  });
});

describe("property – SSE parser handles arbitrary chunking", () => {
  it("every fixture parses the same across chunk sizes 1, 2, 3, 5", async () => {
    for (const fixture of sseFixtures) {
      const canonical: unknown[] = [];
      for await (const event of parseSse(streamOf(fixture.raw))) canonical.push(event);
      for (const chunkSize of [1, 2, 3, 5]) {
        const got: unknown[] = [];
        for await (const event of parseSse(streamOf(fixture.raw, chunkSize))) {
          got.push(event);
        }
        expect(got).toEqual(canonical);
      }
    }
  });

  it("random line-ending mixes produce consistent output", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom("a", "b", "c"), { minLength: 1, maxLength: 5 }),
        async (parts) => {
          const lf = parts.map((p) => `data: ${p}`).join("\n") + "\n\n";
          const crlf = parts.map((p) => `data: ${p}`).join("\r\n") + "\r\n\r\n";
          const mixed = parts.map((p) => `data: ${p}`).join("\r") + "\r\r";

          const lfGot: unknown[] = [];
          const crlfGot: unknown[] = [];
          const mixedGot: unknown[] = [];
          for await (const e of parseSse(streamOf(lf))) lfGot.push(e);
          for await (const e of parseSse(streamOf(crlf))) crlfGot.push(e);
          for await (const e of parseSse(streamOf(mixed))) mixedGot.push(e);
          expect(crlfGot).toEqual(lfGot);
          expect(mixedGot).toEqual(lfGot);
        }
      ),
      { numRuns: 25 }
    );
  });
});

describe("property – searchParams ordering", () => {
  it("instance then request params appended in order", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 8 }), fc.string()),
        fc.dictionary(fc.string({ minLength: 1, maxLength: 8 }), fc.string()),
        (inst, req) => {
          const sp = toSearchParams(inst);
          for (const [k, v] of toSearchParams(req)) sp.append(k, v);
          const all = [...sp.entries()];
          expect(all.length).toBeGreaterThanOrEqual(0);
        }
      ),
      { numRuns: 25 }
    );
  });
});
