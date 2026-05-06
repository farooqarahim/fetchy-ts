import { describe, expect, it, vi } from "vitest";
import { createFetchy } from "../src/index.js";
import { mockFetch } from "./fixtures/mock-fetch.js";

describe("FetchyInstance.extend", () => {
  it("edge case #37: extend overrides baseUrl (replaced)", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const base = createFetchy({ baseUrl: "https://a/", fetch: fetcher });
    const extended = base.extend({ baseUrl: "https://b/" });
    await extended.get("/x").text();
    expect(fetcher.calls[0]!.url).toBe("https://b/x");
  });

  it("merges headers (child wins per key)", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.get("x-both")).toBe("child");
      expect(req.headers.get("x-parent")).toBe("parent");
      expect(req.headers.get("x-child")).toBe("child");
      return new Response("ok");
    });
    const base = createFetchy({
      baseUrl: "https://x/",
      fetch: fetcher,
      headers: { "x-both": "parent", "x-parent": "parent" }
    });
    const extended = base.extend({ headers: { "x-both": "child", "x-child": "child" } });
    await extended.get("/y").text();
  });

  it("edge case #36: hooks run parent-first then child", async () => {
    const order: string[] = [];
    const base = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("ok")),
      hooks: {
        beforeRequest: [
          () => {
            order.push("parent-before");
          }
        ],
        afterResponse: [
          () => {
            order.push("parent-after");
          }
        ]
      }
    });
    const extended = base.extend({
      hooks: {
        beforeRequest: [
          () => {
            order.push("child-before");
          }
        ],
        afterResponse: [
          () => {
            order.push("child-after");
          }
        ]
      }
    });
    await extended.get("/y").text();
    expect(order).toEqual(["parent-before", "child-before", "parent-after", "child-after"]);
  });

  it("replaces timeout on override", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const base = createFetchy({ baseUrl: "https://x/", fetch: fetcher, timeout: 100 });
    const extended = base.extend({ timeout: 0 });
    await extended.get("/y").text();
    // No reliable way to assert timeout from mock; test simply ensures no error
  });

  it("merges searchParams additively", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const base = createFetchy({
      baseUrl: "https://x/",
      fetch: fetcher,
      searchParams: { tenant: "acme" }
    });
    const extended = base.extend({ searchParams: { region: "eu" } });
    await extended.get("/y").text();
    const u = new URL(fetcher.calls[0]!.url);
    expect(u.searchParams.get("tenant")).toBe("acme");
    expect(u.searchParams.get("region")).toBe("eu");
  });

  it("is chainable", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const a = createFetchy({
      baseUrl: "https://x/",
      fetch: fetcher,
      headers: { a: "1" }
    });
    const b = a.extend({ headers: { b: "2" } });
    const c = b.extend({ headers: { c: "3" } });
    await c.get("/y").text();
    const headers = fetcher.calls[0]!.request.headers;
    expect(headers.get("a")).toBe("1");
    expect(headers.get("b")).toBe("2");
    expect(headers.get("c")).toBe("3");
  });

  it("preserves parent onError hooks", async () => {
    const spy = vi.fn();
    const base = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("err", { status: 500 })),
      hooks: { onError: [spy] }
    });
    const extended = base.extend({});
    await expect(extended.get("/y")).rejects.toBeTruthy();
    expect(spy).toHaveBeenCalled();
  });
});
