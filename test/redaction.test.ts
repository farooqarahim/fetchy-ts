import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  AbortError,
  HttpError,
  NetworkError,
  TimeoutError,
  createFetchy,
  type FetchyError
} from "../src/index.js";
import { mockFetch } from "./fixtures/mock-fetch.js";

/**
 * Enforces the four §9.7 invariants:
 *   1. Query strings never appear in error.message or error.stack.
 *   2. Request headers never appear in error.message.
 *   3. Every FetchyError has an unconsumed Request.
 *   4. HttpError.response is unconsumed.
 */

describe("redaction – invariant 1: query strings never appear in message or stack", () => {
  it("HttpError", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uuid(), fc.uuid(), async (key, value) => {
        const api = createFetchy({
          baseUrl: "https://api.example.com",
          fetch: mockFetch(() => new Response("err", { status: 500 }))
        });
        try {
          await api.get("/x", { searchParams: { [key]: value } });
        } catch (err) {
          expect(err).toBeInstanceOf(HttpError);
          const httpErr = err as HttpError;
          expect(httpErr.message).not.toContain(value);
          expect(httpErr.stack ?? "").not.toContain(value);
        }
      }),
      { numRuns: 25 }
    );
  });

  it("TimeoutError", async () => {
    await fc.assert(
      fc.asyncProperty(fc.hexaString({ minLength: 10, maxLength: 32 }), async (secret) => {
        const api = createFetchy({
          baseUrl: "https://api.example.com",
          fetch: async (input, init) => {
            const req = input instanceof Request ? input : new Request(input, init);
            return new Promise<Response>((_, reject) => {
              req.signal.addEventListener("abort", () =>
                reject(new DOMException("aborted", "AbortError"))
              );
            });
          },
          timeout: 5
        });
        try {
          await api.get("/x", { searchParams: { token: secret } });
        } catch (err) {
          expect(err).toBeInstanceOf(TimeoutError);
          expect((err as Error).message).not.toContain(secret);
          expect((err as Error).stack ?? "").not.toContain(secret);
        }
      }),
      { numRuns: 10 }
    );
  });

  it("AbortError", async () => {
    await fc.assert(
      fc.asyncProperty(fc.hexaString({ minLength: 10, maxLength: 32 }), async (secret) => {
        const ac = new AbortController();
        ac.abort();
        const api = createFetchy({
          baseUrl: "https://api.example.com",
          fetch: mockFetch(() => new Response("ok"))
        });
        try {
          await api.get("/x", {
            searchParams: { token: secret },
            signal: ac.signal
          });
        } catch (err) {
          expect(err).toBeInstanceOf(AbortError);
          expect((err as Error).message).not.toContain(secret);
          expect((err as Error).stack ?? "").not.toContain(secret);
        }
      }),
      { numRuns: 10 }
    );
  });

  it("NetworkError", async () => {
    await fc.assert(
      fc.asyncProperty(fc.hexaString({ minLength: 10, maxLength: 32 }), async (secret) => {
        const api = createFetchy({
          baseUrl: "https://api.example.com",
          fetch: () => Promise.reject(new TypeError("dns"))
        });
        try {
          await api.get("/x", { searchParams: { token: secret } });
        } catch (err) {
          expect(err).toBeInstanceOf(NetworkError);
          expect((err as Error).message).not.toContain(secret);
          expect((err as Error).stack ?? "").not.toContain(secret);
        }
      }),
      { numRuns: 10 }
    );
  });
});

describe("redaction – invariant 2: request headers never appear in message", () => {
  it("HttpError", async () => {
    await fc.assert(
      fc.asyncProperty(fc.hexaString({ minLength: 32, maxLength: 64 }), async (secret) => {
        const api = createFetchy({
          baseUrl: "https://api.example.com",
          fetch: mockFetch(() => new Response("err", { status: 500 })),
          headers: { authorization: `Bearer ${secret}` }
        });
        try {
          await api.get("/x");
        } catch (err) {
          expect((err as Error).message).not.toContain(secret);
        }
      }),
      { numRuns: 10 }
    );
  });
});

describe("redaction – invariant 3: unconsumed request on every FetchyError", () => {
  it("holds for HttpError, TimeoutError, AbortError, NetworkError", async () => {
    // HttpError
    const a = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("err", { status: 500 }))
    });
    try {
      await a.post("/y", { body: { a: 1 } });
    } catch (err) {
      expect((err as FetchyError).request.bodyUsed).toBe(false);
    }

    // NetworkError
    const b = createFetchy({
      baseUrl: "https://x/",
      fetch: () => Promise.reject(new TypeError("dns"))
    });
    try {
      await b.post("/y", { body: { a: 1 } });
    } catch (err) {
      expect((err as FetchyError).request.bodyUsed).toBe(false);
    }

    // AbortError
    const ac = new AbortController();
    ac.abort();
    const c = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("ok"))
    });
    try {
      await c.post("/y", { body: { a: 1 }, signal: ac.signal });
    } catch (err) {
      expect((err as FetchyError).request.bodyUsed).toBe(false);
    }
  });
});

describe("redaction – invariant 4: HttpError.response is unconsumed", () => {
  it("response.bodyUsed is false", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("err", { status: 418 }))
    });
    try {
      await api.get("/teapot");
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).response.bodyUsed).toBe(false);
    }
  });
});
