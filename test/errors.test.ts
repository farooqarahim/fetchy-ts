import { describe, it, expect } from "vitest";
import {
  AbortError,
  FetchyError,
  HttpError,
  NetworkError,
  TimeoutError,
  invalidBody,
  invalidOptions,
  invalidUrl,
  normalizeError,
  redactUrl
} from "../src/errors.js";

describe("redactUrl", () => {
  it("strips query string", () => {
    expect(redactUrl("https://api.example.com/x?token=abc")).toBe(
      "https://api.example.com/x"
    );
  });

  it("strips hash", () => {
    expect(redactUrl("https://x/y#secret")).toBe("https://x/y");
  });

  it("passes through when URL is malformed", () => {
    expect(redactUrl("not a url?oops=1")).toBe("not a url");
  });
});

describe("HttpError", () => {
  it("has name HttpError and captures status/response", () => {
    const req = new Request("https://api/x?token=abc", { method: "POST" });
    const res = new Response("body", { status: 404 });
    const err = new HttpError(req, res);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(FetchyError);
    expect(err.name).toBe("HttpError");
    expect(err.status).toBe(404);
    expect(err.response).toBe(res);
    expect(err.code).toBe("HTTP_ERROR");
    expect(err.message).not.toContain("token=abc");
    expect(err.message).toContain("POST");
    expect(err.message).toContain("404");
    expect(res.bodyUsed).toBe(false);
  });
});

describe("TimeoutError", () => {
  it("carries timeout value", () => {
    const req = new Request("https://api/x");
    const err = new TimeoutError(req, 5000);
    expect(err.name).toBe("TimeoutError");
    expect(err.timeoutMs).toBe(5000);
    expect(err.code).toBe("TIMEOUT");
    expect(err.message).toContain("5000");
  });
});

describe("NetworkError + AbortError", () => {
  it("NetworkError preserves cause", () => {
    const req = new Request("https://api/x");
    const original = new TypeError("DNS fail");
    const err = new NetworkError(req, original);
    expect(err.name).toBe("NetworkError");
    expect(err.cause).toBe(original);
    expect(err.code).toBe("NETWORK_ERROR");
  });

  it("AbortError", () => {
    const req = new Request("https://api/x");
    const err = new AbortError(req);
    expect(err.name).toBe("AbortError");
    expect(err.code).toBe("ABORTED");
  });
});

describe("invalid* factories", () => {
  const req = new Request("https://x/");
  it("invalidUrl", () => {
    const err = invalidUrl("bad", req);
    expect(err.code).toBe("INVALID_URL");
  });
  it("invalidBody", () => {
    const err = invalidBody("bad", req);
    expect(err.code).toBe("INVALID_BODY");
  });
  it("invalidOptions", () => {
    const err = invalidOptions("bad", req);
    expect(err.code).toBe("INVALID_OPTIONS");
  });
});

describe("normalizeError", () => {
  const req = new Request("https://api/x");

  it("passes through FetchyError subclasses", () => {
    const orig = new HttpError(req, new Response(null, { status: 500 }));
    const out = normalizeError(orig, req, undefined, 0);
    expect(out).toBe(orig);
  });

  it("maps timeout-origin abort to TimeoutError", () => {
    const abort = new AbortController();
    const timeoutSignal = AbortSignal.timeout(0); // fires immediately
    // Wait for tick so signal aborts
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        const err = new DOMException("The operation was aborted", "AbortError");
        const normalized = normalizeError(err, req, timeoutSignal, 250);
        expect(normalized).toBeInstanceOf(TimeoutError);
        abort.abort();
        resolve();
      }, 5);
    });
  });

  it("maps non-timeout abort to AbortError", () => {
    const err = new DOMException("aborted", "AbortError");
    const out = normalizeError(err, req, undefined, 0);
    expect(out).toBeInstanceOf(AbortError);
  });

  it("maps arbitrary error to NetworkError with cause", () => {
    const original = new TypeError("boom");
    const out = normalizeError(original, req, undefined, 0);
    expect(out).toBeInstanceOf(NetworkError);
    expect(out.cause).toBe(original);
  });
});
