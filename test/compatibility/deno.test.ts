// Deno smoke test.
//
// Excluded from the default Vitest run. Invoked in CI with
// `deno test --allow-net --allow-env test/compatibility/deno.test.ts`. Uses
// Deno's standard test API rather than Vitest's, so Deno runs it natively.

// @ts-ignore -- Deno provides a global `Deno.test` at runtime.
const test = (globalThis as { Deno?: { test: unknown } }).Deno?.test as
  | ((name: string, fn: () => Promise<void> | void) => void)
  | undefined;

import { createFetchy } from "../../src/index.js";
import { parseSse } from "../../src/sse/parser.js";

if (test) {
  test("fetchy round-trip on Deno", async () => {
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      fetch: async () => new Response("deno-ok", { status: 200 })
    });
    const out = await api.get("/x").text();
    if (out !== "deno-ok") throw new Error(`unexpected body: ${out}`);
  });

  test("fetchy SSE parser handles a stream on Deno", async () => {
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode("data: hi\n\n"));
        c.close();
      }
    });
    const events: unknown[] = [];
    for await (const e of parseSse(stream)) events.push(e);
    if (events.length !== 1) throw new Error("expected 1 event");
  });
}
