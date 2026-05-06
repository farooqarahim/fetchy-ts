import { describe, expect, it } from "vitest";
import { createFetchy } from "../../src/index.js";

/**
 * Node 20/22 smoke test. The runtime matrix in §13.1 requires `fetch`,
 * `Request`, `Response`, `AbortController`, `AbortSignal.timeout`, and
 * `AbortSignal.any` on globalThis. This test asserts those exist and that a
 * tiny in-memory pipeline round-trips.
 */

describe("Node compatibility (runtime check)", () => {
  it("required platform globals are present", () => {
    expect(typeof globalThis.fetch).toBe("function");
    expect(typeof Request).toBe("function");
    expect(typeof Response).toBe("function");
    expect(typeof Headers).toBe("function");
    expect(typeof AbortController).toBe("function");
    expect(typeof AbortSignal.timeout).toBe("function");
    expect(typeof AbortSignal.any).toBe("function");
    expect(typeof TextDecoder).toBe("function");
    expect(typeof ReadableStream).toBe("function");
  });

  it("round-trips against a local fixture fetch", async () => {
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      fetch: async (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        return new Response(
          JSON.stringify({ url: req.url, method: req.method }),
          {
            status: 200,
            headers: { "content-type": "application/json" }
          }
        );
      }
    });
    const res = await api
      .get<{ url: string; method: string }>("/hello")
      .json();
    expect(res.url).toBe("https://api.example.com/hello");
    expect(res.method).toBe("GET");
  });
});
