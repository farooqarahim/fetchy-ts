import { bench, describe } from "vitest";
import { createFetchy } from "../src/index.js";

describe("createFetchy – factory cold-start", () => {
  bench("bare", () => {
    createFetchy();
  });

  bench("with baseUrl + headers + searchParams", () => {
    createFetchy({
      baseUrl: "https://api.example.com",
      headers: { "x-client": "bench" },
      searchParams: { tenant: "acme" },
      timeout: 5_000
    });
  });
});
