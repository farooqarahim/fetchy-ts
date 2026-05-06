import { describe, expect, it } from "vitest";
import { createFetchy } from "../src/index.js";
import { parseSse, parseEventBlock } from "../src/sse/parser.js";
import { sse } from "../src/sse/index.js";
import { sseFixtures, streamOf } from "./fixtures/sse-streams.js";
import { mockFetch } from "./fixtures/mock-fetch.js";

describe("SSE parser (fixtures)", () => {
  it.each(sseFixtures)("parses: $name", async ({ raw, expected }) => {
    const stream = streamOf(raw);
    const got: unknown[] = [];
    for await (const event of parseSse(stream)) got.push(event);
    expect(got).toEqual(expected);
  });

  it("parses across chunk boundaries", async () => {
    const stream = streamOf("data: a\n\ndata: b\n\n", 1);
    const got: unknown[] = [];
    for await (const event of parseSse(stream)) got.push(event);
    expect(got).toEqual([{ data: "a" }, { data: "b" }]);
  });
});

describe("parseEventBlock", () => {
  it("empty block yields undefined", () => {
    expect(parseEventBlock("")).toBeUndefined();
  });

  it("comment-only yields undefined", () => {
    expect(parseEventBlock(": heartbeat")).toBeUndefined();
  });
});

describe("sse()", () => {
  it("yields events from a streaming response", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(
        () =>
          new Response(streamOf("data: one\n\ndata: two\n\n"), {
            status: 200,
            headers: { "content-type": "text/event-stream" }
          })
      )
    });
    const events: unknown[] = [];
    for await (const ev of sse(api, "/stream")) events.push(ev);
    expect(events).toEqual([{ data: "one" }, { data: "two" }]);
  });

  it("injects Accept: text/event-stream unless overridden", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.get("accept")).toContain("text/event-stream");
      return new Response(streamOf(""), {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    // Consume the iterator to trigger the request
    const iter = sse(api, "/stream")[Symbol.asyncIterator]();
    await iter.next();
  });

  it("throws HttpError on non-2xx when throwHttpErrors is true", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("nope", { status: 403 }))
    });
    await expect(async () => {
      for await (const event of sse(api, "/stream")) void event;
    }).rejects.toMatchObject({ name: "HttpError" });
  });

  it("yields zero events on non-2xx when throwHttpErrors is false", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("nope", { status: 403 })),
      throwHttpErrors: false
    });
    const events: unknown[] = [];
    for await (const ev of sse(api, "/stream")) events.push(ev);
    expect(events).toEqual([]);
  });

  it("cancels reader when caller breaks", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode("data: one\n\n"));
        // Don't close; simulate long-lived stream
      },
      cancel() {
        cancelled = true;
      }
    });
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(
        () =>
          new Response(stream, {
            status: 200,
            headers: { "content-type": "text/event-stream" }
          })
      )
    });
    for await (const event of sse(api, "/stream")) {
      void event;
      break;
    }
    // Allow microtasks to propagate cancellation
    await new Promise((r) => setTimeout(r, 10));
    expect(cancelled).toBe(true);
  });
});
