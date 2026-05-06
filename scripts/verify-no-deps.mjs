import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const deps = Object.keys(pkg.dependencies ?? {});

if (deps.length > 0) {
  process.stderr.write(`Runtime dependencies are not allowed: ${deps.join(", ")}\n`);
  process.exit(1);
}

process.stderr.write("verify:no-deps passed\n");
