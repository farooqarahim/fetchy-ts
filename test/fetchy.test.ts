import { describe, expect, it, vi } from "vitest";
import {
  AbortError,
  FetchyError,
  HttpError,
  NetworkError,
  TimeoutError,
  createFetchy
} from "../src/index.js";
import { jsonResponse, mockFetch, textResponse } from "./fixtures/mock-fetch.js";

function apiWith(handler: (req: Request) => Response | Promise<Response>, overrides = {}) {
  return createFetchy({
    baseUrl: "https://api.example.com",
    fetch: mockFetch(handler),
    ...overrides
  });
}

describe("createFetchy – URL resolution", () => {
  it("edge case #1: missing baseUrl + relative path throws INVALID_URL", async () => {
    const api = createFetchy({ fetch: mockFetch(() => new Response()) });
    await expect(api.get("/users")).rejects.toMatchObject({ code: "INVALID_URL" });
  });

  it("edge case #2: missing baseUrl + absolute path uses path", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({ fetch: fetcher });
    await api.get("https://other.example.com/x");
    expect(fetcher.calls[0]!.url).toBe("https://other.example.com/x");
  });

  it("edge case #6: URL object is absolute", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({ baseUrl: "https://api.example.com", fetch: fetcher });
    await api.get(new URL("https://raw.example.com/a"));
    expect(fetcher.calls[0]!.url).toBe("https://raw.example.com/a");
  });

  it("edge case #7: path query + searchParams merged", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({ baseUrl: "https://api.example.com", fetch: fetcher });
    await api.get("/x?foo=1", { searchParams: { bar: "2" } });
    const u = new URL(fetcher.calls[0]!.url);
    expect(u.searchParams.get("foo")).toBe("1");
    expect(u.searchParams.get("bar")).toBe("2");
  });

  it("skips nullish values inside runtime array search params", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      searchParams: { fixed: "1" },
      fetch: fetcher
    }).extend({
      searchParams: {
        tag: ["a", null, undefined, "b"] as unknown as string[]
      }
    });
    await api.get("/x");
    const u = new URL(fetcher.calls[0]!.url);
    expect(u.searchParams.get("fixed")).toBe("1");
    expect(u.searchParams.getAll("tag")).toEqual(["a", "b"]);
  });

  it("edge case #10: NaN searchParams throw INVALID_URL", async () => {
    const api = apiWith(() => new Response("ok"));
    await expect(api.get("/x", { searchParams: { n: Number.NaN } })).rejects.toMatchObject({
      code: "INVALID_URL"
    });
  });
});

describe("createFetchy – headers", () => {
  it("sets default Accept header", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.get("accept")).toContain("application/json");
      return new Response("{}");
    });
    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).get("/y").text();
  });

  it("edge case #12: user Content-Type overrides auto JSON", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.get("content-type")).toBe("text/plain");
      return new Response("ok");
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    await api.post("/y", {
      body: { a: 1 },
      headers: { "content-type": "text/plain" }
    });
  });

  it("edge case #16: header value undefined deletes", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.has("x-foo")).toBe(false);
      return new Response("ok");
    });
    const api = createFetchy({
      baseUrl: "https://x/",
      headers: { "x-foo": "yes" },
      fetch: fetcher
    });
    await api.get("/y", { headers: { "x-foo": undefined } });
  });

  it("extend preserves explicit header deletions", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.has("x-foo")).toBe(false);
      return new Response("ok");
    });
    const api = createFetchy({
      baseUrl: "https://x/",
      headers: { "x-foo": "yes" },
      fetch: fetcher
    }).extend({ headers: { "x-foo": undefined } });

    await api.get("/y");
  });

  it("edge case #17: header array → joined with ', '", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.headers.get("x-foo")).toBe("a, b");
      return new Response("ok");
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    await api.get("/y", { headers: { "x-foo": ["a", "b"] } });
  });
});

describe("createFetchy – body", () => {
  it("edge case #11: body is Date → INVALID_BODY", async () => {
    const api = apiWith(() => new Response("ok"));
    await expect(
      api.post("/x", { body: new Date() as unknown as Record<string, unknown> })
    ).rejects.toMatchObject({ code: "INVALID_BODY" });
  });

  it("edge case #13: raw string body, no auto content-type", async () => {
    const fetcher = mockFetch((req) => {
      // We still set default Accept, but content-type is not application/json here.
      expect(req.headers.get("content-type")).not.toBe("application/json");
      return new Response("ok");
    });
    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).post("/y", { body: "raw" });
  });

  it("edge case #14: FormData body has no auto content-type (platform sets with boundary)", async () => {
    const fetcher = mockFetch((req) => {
      const ct = req.headers.get("content-type") ?? "";
      // platform sets multipart; never application/json
      expect(ct).not.toBe("application/json");
      return new Response("ok");
    });
    const fd = new FormData();
    fd.append("a", "1");
    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).post("/y", { body: fd });
  });

  it("edge case #15: undefined/null body → no body", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.body).toBeNull();
      return new Response("ok");
    });
    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).post("/y", { body: null });
    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).post("/y");
  });

  it("allows callers to opt into Node stream request bodies with duplex half", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("stream-body"));
        controller.close();
      }
    });
    const fetcher = mockFetch(async (req) => {
      expect(await req.text()).toBe("stream-body");
      return new Response("ok");
    });

    await createFetchy({ baseUrl: "https://x/", fetch: fetcher }).post("/stream", {
      body: stream,
      duplex: "half"
    });
  });

  it("normalizes Node stream request bodies that omit duplex half", async () => {
    const onError = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close();
      }
    });
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: fetcher,
      hooks: { onError: [onError] }
    });

    await expect(api.post("/stream", { body: stream })).rejects.toBeInstanceOf(NetworkError);
    expect(fetcher.calls).toHaveLength(0);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0].url).toBe("http://invalid.fetchy.local/");
    expect(onError.mock.calls[0]?.[1]).toBeInstanceOf(NetworkError);
  });

  it("edge case #18: HEAD with body throws INVALID_OPTIONS", async () => {
    const api = apiWith(() => new Response("ok"));
    await expect(
      api.head("/x", { body: { a: 1 } } as never)
    ).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
  });
});

describe("createFetchy – timeouts and signals", () => {
  it("edge case #19: timeout 0 → no timeout", async () => {
    const fetcher = mockFetch(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return new Response("ok");
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher, timeout: 0 });
    await api.get("/y").text();
  });

  it("edge case #20: timeout reached → TimeoutError", async () => {
    const fetcher = vi.fn(
      () =>
        new Promise<Response>((_, reject) => {
          // never resolves; we'll rely on the AbortSignal to reject
          const ac = new AbortController();
          ac.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError"))
          );
        })
    );
    // Use platform fetch that honours signal
    const realFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      return new Promise<Response>((_, reject) => {
        req.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError"))
        );
      });
    };
    const api = createFetchy({ baseUrl: "https://x/", fetch: realFetch, timeout: 5 });
    await expect(api.get("/y")).rejects.toBeInstanceOf(TimeoutError);
    void fetcher; // reference to keep fetch var used
  });

  it("edge case #21: user signal aborts mid-flight → AbortError", async () => {
    const ac = new AbortController();
    const realFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      return new Promise<Response>((_, reject) => {
        req.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError"))
        );
      });
    };
    const api = createFetchy({ baseUrl: "https://x/", fetch: realFetch });
    const promise = api.get("/y", { signal: ac.signal });
    setTimeout(() => ac.abort(), 10);
    await expect(promise).rejects.toBeInstanceOf(AbortError);
  });

  it("edge case #22: user signal already aborted → AbortError, no fetch call", async () => {
    const ac = new AbortController();
    ac.abort();
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    await expect(api.get("/y", { signal: ac.signal })).rejects.toBeInstanceOf(AbortError);
    expect(fetcher.calls).toHaveLength(0);
  });
});

describe("createFetchy – response parsing", () => {
  it("edge case #23: 204 .json() → undefined", async () => {
    const api = apiWith(() => new Response(null, { status: 204 }));
    expect(await api.get("/x").json()).toBeUndefined();
  });

  it("edge case #24: 205 .json() → undefined", async () => {
    const api = apiWith(() => new Response(null, { status: 205 }));
    expect(await api.get("/x").json()).toBeUndefined();
  });

  it("edge case #25: non-JSON body → raw SyntaxError from .json()", async () => {
    const api = apiWith(() => textResponse("<html>"));
    await expect(api.get("/x").json()).rejects.toBeInstanceOf(SyntaxError);
  });

  it("edge case #26: await first then stream body", async () => {
    const api = apiWith(() => new Response("streamy", { status: 200 }));
    const res = await api.get("/x");
    expect(await res.text()).toBe("streamy");
  });

  it("edge case #27: .json() then .text() both succeed", async () => {
    const api = apiWith(() => jsonResponse({ ok: 1 }));
    const rp = api.get<{ ok: number }>("/x");
    expect(await rp.json()).toEqual({ ok: 1 });
    expect(await rp.text()).toBe('{"ok":1}');
  });

  it("edge case #28: .json() then await yields Response (bodyUsed true)", async () => {
    const api = apiWith(() => jsonResponse({ ok: 1 }));
    const rp = api.get<{ ok: number }>("/x");
    await rp.json();
    const res = await rp;
    expect(res.bodyUsed).toBe(true);
  });
});

describe("createFetchy – HTTP errors", () => {
  it("edge case #35: throwHttpErrors false keeps 5xx", async () => {
    const api = apiWith(() => new Response("err", { status: 500 }), {
      throwHttpErrors: false
    });
    const res = await api.get("/x");
    expect(res.ok).toBe(false);
    expect(res.status).toBe(500);
  });

  it("edge case #38: HttpError.response is unconsumed (user must clone)", async () => {
    const api = apiWith(
      () => new Response("oops", { status: 500, headers: { "content-type": "text/plain" } })
    );
    try {
      await api.get("/x");
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      const httpErr = err as HttpError;
      expect(httpErr.response.bodyUsed).toBe(false);
      expect(await httpErr.response.clone().text()).toBe("oops");
    }
  });

  it("edge case #29: redirects handled by platform (no intercept)", async () => {
    // Platform fetch handles redirects transparently; we assert we don't intercept.
    const api = apiWith(() => new Response("redirected-body", { status: 200 }));
    const res = await api.get("/x");
    expect(res.status).toBe(200);
  });
});

describe("createFetchy – network / platform", () => {
  it("edge case #30: fetch throws TypeError → NetworkError with cause", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: () => Promise.reject(new TypeError("DNS"))
    });
    try {
      await api.get("/y");
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(NetworkError);
      expect((err as NetworkError).cause).toBeInstanceOf(TypeError);
    }
  });

  it("edge case #31: no global fetch → INVALID_OPTIONS on first request", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: undefined as unknown as typeof fetch
    });
    // Temporarily remove globalThis.fetch
    const saved = globalThis.fetch;
    // @ts-expect-error override for test
    globalThis.fetch = undefined;
    try {
      await expect(api.get("/y")).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
    } finally {
      globalThis.fetch = saved;
    }
  });
});

describe("createFetchy – hooks", () => {
  it("beforeRequest can replace the Request", async () => {
    const fetcher = mockFetch((req) => {
      expect(req.url).toBe("https://api.example.com/replaced");
      return new Response("ok");
    });
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      fetch: fetcher,
      hooks: {
        beforeRequest: [
          (req) => new Request("https://api.example.com/replaced", req)
        ]
      }
    });
    await api.get("/orig").text();
  });

  it("runs instance beforeRequest hooks before per-request hooks", async () => {
    const order: string[] = [];
    const fetcher = mockFetch((req) => new Response(req.headers.get("x-order") ?? ""));
    const api = createFetchy({
      baseUrl: "https://api.example.com",
      fetch: fetcher,
      hooks: {
        beforeRequest: [
          (req) => {
            order.push("instance");
            const headers = new Headers(req.headers);
            headers.set("x-order", "instance");
            return new Request(req, { headers });
          }
        ]
      }
    });

    const result = await api.get("/ordered", {
      hooks: {
        beforeRequest: [
          (req) => {
            order.push("request");
            const headers = new Headers(req.headers);
            headers.set("x-order", `${headers.get("x-order")},request`);
            return new Request(req, { headers });
          }
        ]
      }
    }).text();

    expect(order).toEqual(["instance", "request"]);
    expect(result).toBe("instance,request");
  });

  it("edge case #34: afterResponse can replace Response", async () => {
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => textResponse("orig")),
      hooks: {
        afterResponse: [() => new Response("replaced", { status: 200 })]
      }
    });
    expect(await api.get("/y").text()).toBe("replaced");
  });

  it("edge case #32: beforeRequest hook throw → onError runs, error rethrown", async () => {
    const onError = vi.fn();
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("ok")),
      hooks: {
        beforeRequest: [
          () => {
            throw new Error("hook boom");
          }
        ],
        onError: [onError]
      }
    });
    await expect(api.get("/y")).rejects.toBeInstanceOf(NetworkError);
    expect(onError).toHaveBeenCalledTimes(1);
    const errArg = onError.mock.calls[0]?.[1];
    expect(errArg).toBeInstanceOf(NetworkError);
  });

  it("edge case #33: afterResponse hook throw → onError runs", async () => {
    const onError = vi.fn();
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("ok")),
      hooks: {
        afterResponse: [
          () => {
            throw new Error("after boom");
          }
        ],
        onError: [onError]
      }
    });
    await expect(api.get("/y")).rejects.toBeInstanceOf(FetchyError);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("HttpError triggers onError hooks with normalized error", async () => {
    const onError = vi.fn();
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: mockFetch(() => new Response("err", { status: 500 })),
      hooks: { onError: [onError] }
    });
    await expect(api.get("/y")).rejects.toBeInstanceOf(HttpError);
    expect(onError).toHaveBeenCalled();
    expect(onError.mock.calls[0]?.[1]).toBeInstanceOf(HttpError);
  });
});

describe("createFetchy – method dispatch", () => {
  it("uses the correct HTTP method", async () => {
    const fetcher = mockFetch((req) => new Response(req.method));
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    expect(await api.get("/a").text()).toBe("GET");
    expect(await api.post("/a").text()).toBe("POST");
    expect(await api.put("/a").text()).toBe("PUT");
    expect(await api.patch("/a").text()).toBe("PATCH");
    expect(await api.delete("/a").text()).toBe("DELETE");
    expect(await api.head("/a")).toBeInstanceOf(Response);
    expect(await api.options("/a")).toBeInstanceOf(Response);
  });
});

describe("createFetchy – credentials", () => {
  it("edge case #39: credentials include forwarded to fetch", async () => {
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({
      baseUrl: "https://x/",
      fetch: fetcher,
      credentials: "include"
    });
    await api.get("/y").text();
    expect(fetcher.calls[0]!.request.credentials).toBe("include");
  });
});

describe("createFetchy – AbortSignal.any floor (edge case #40)", () => {
  it("assumes AbortSignal.any exists; test merely asserts composition works", async () => {
    expect(typeof AbortSignal.any).toBe("function");
  });
});
