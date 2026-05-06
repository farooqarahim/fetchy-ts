import type { SizeLimitConfig } from "size-limit";

const config: SizeLimitConfig = [
  {
    name: "Core (full)",
    path: "dist/index.js",
    limit: "3.5 KB",
    gzip: true
  },
  {
    name: "Core tree-shaken: createFetchy + HttpError",
    path: "dist/index.js",
    import: "{ createFetchy, HttpError }",
    limit: "3.5 KB",
    gzip: true
  },
  {
    name: "Retry module",
    path: "dist/retry/index.js",
    limit: "1.3 KB",
    gzip: true
  },
  {
    name: "SSE module",
    path: "dist/sse/index.js",
    limit: "1.5 KB",
    gzip: true
  }
];

export default config;
