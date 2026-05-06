import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const TEST_DIRS = ["test"];
const TOTAL_EDGE_CASES = 40;
const SPEC_REF = "§11";

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walk(full, acc);
    } else if (entry.endsWith(".ts")) {
      acc.push(full);
    }
  }
  return acc;
}

const files = [];
for (const root of TEST_DIRS) files.push(...walk(root));
const haystack = files.map((file) => readFileSync(file, "utf8")).join("\n");

const missing = [];
for (let i = 1; i <= TOTAL_EDGE_CASES; i += 1) {
  const marker = new RegExp(`edge case #${i}\\b`);
  if (!marker.test(haystack)) missing.push(i);
}

if (missing.length > 0) {
  process.stderr.write(
    `Missing edge case traceability markers (${SPEC_REF}): ${missing
      .map((n) => `#${n}`)
      .join(", ")}\n`
  );
  process.exit(1);
}

process.stderr.write(
  `All ${TOTAL_EDGE_CASES} edge cases traced (${SPEC_REF}) across ${files.length} test files.\n`
);
