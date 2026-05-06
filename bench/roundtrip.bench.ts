import { bench, describe } from "vitest";
import { createFetchy } from "../src/index.js";

const fixtureFetch: typeof fetch = async (input, init) => {
  const req = input instanceof Request ? input : new Request(input, init);
  return new Response(
    JSON.stringify({ ok: true, url: req.url }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
};

const api = createFetchy({
  baseUrl: "https://api.example.com",
  fetch: fixtureFetch
});

describe("createFetchy – per-request overhead (fixture fetch)", () => {
  bench("GET .json() 1KB", async () => {
    await api.get<{ ok: boolean; url: string }>("/users/42").json();
  });

  bench("POST .json() with JSON body", async () => {
    await api.post<{ ok: boolean }>("/users", { body: { name: "ada" } }).json();
  });

  bench("await Response, no body read", async () => {
    await api.get("/users/42");
  });
});
