import { describe, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { createFetchy } from "../../src/index.js";

/**
 * Cloudflare Workers smoke test via Miniflare. The test starts a Miniflare
 * instance that runs a tiny Worker. Our fetchy instance runs in the Node test
 * process and calls the Miniflare URL, exercising the platform Request /
 * Response / ReadableStream primitives exactly as a Worker would.
 */

describe("Workers compatibility (Miniflare)", () => {
  it("round-trips JSON through a Miniflare Worker", async () => {
    const mf = new Miniflare({
      modules: true,
      script: `
        export default {
          async fetch(request) {
            const url = new URL(request.url);
            return Response.json({ url: url.pathname, method: request.method });
          }
        }
      `
    });
    try {
      const url = await mf.ready.then((server) => server.toString());
      const api = createFetchy({ baseUrl: url });
      const got = await api.get<{ url: string; method: string }>("/x").json();
      expect(got.url).toBe("/x");
      expect(got.method).toBe("GET");
    } finally {
      await mf.dispose();
    }
  }, 20_000);
});
