// Bun smoke test.
//
// Excluded from the default Vitest run (see `vitest.config.ts`) and invoked
// directly in CI with `bun test test/compatibility/bun.test.ts`. The file
// imports the source directly so Bun's TypeScript support can run it without
// a build step.

import { describe, expect, it } from "vitest";
import { createFetchy } from "../../src/index.js";

describe("Bun compatibility (smoke)", () => {
  it("fetch global and required APIs exist", () => {
    expect(typeof globalThis.fetch).toBe("function");
    expect(typeof AbortSignal.any).toBe("function");
  });

  it("round-trips against a fixture fetch", async () => {
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      fetch: async (_input, _init) => new Response("bun-ok", { status: 200 })
    });
    expect(await api.get("/x").text()).toBe("bun-ok");
  });
});
