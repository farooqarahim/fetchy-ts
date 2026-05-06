import { createFetchy } from "../dist/index.js";

const RESPONSE_BODY = JSON.stringify({
  ok: true,
  payload: "x".repeat(1_000)
});

const fixtureFetch = (input, init) => {
  const request = input instanceof Request ? input : new Request(input, init);
  return Promise.resolve(
    new Response(RESPONSE_BODY, {
      status: 200,
      headers: {
        "content-type": "application/json",
        "x-request-url": request.url
      }
    })
  );
};

function measureSync(iterations, fn) {
  for (let i = 0; i < 1_000; i += 1) fn();
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) fn();
  return (performance.now() - start) / iterations;
}

async function measureAsync(iterations, fn) {
  for (let i = 0; i < 500; i += 1) await fn();
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) await fn();
  return (performance.now() - start) / iterations;
}

const factoryMeanMs = measureSync(50_000, () => {
  createFetchy({
    baseUrl: "https://api.example.com",
    headers: { "x-client": "budget" },
    searchParams: { tenant: "acme" },
    timeout: 5_000,
    fetch: fixtureFetch
  });
});

const api = createFetchy({
  baseUrl: "https://api.example.com",
  fetch: fixtureFetch
});

const jsonMeanMs = await measureAsync(2_000, async () => {
  await api.get("/users/42").json();
});

const responseMeanMs = await measureAsync(2_000, async () => {
  await api.get("/users/42");
});

const budgets = [
  { name: "factory", meanMs: factoryMeanMs, limitMs: 0.2 },
  { name: "GET .json() 1KB", meanMs: jsonMeanMs, limitMs: 0.15 },
  { name: "await Response", meanMs: responseMeanMs, limitMs: 0.15 }
];

const failures = budgets.filter(({ meanMs, limitMs }) => meanMs > limitMs);

if (failures.length > 0) {
  const report = failures
    .map(({ name, meanMs, limitMs }) => `${name}: ${meanMs.toFixed(4)}ms > ${limitMs}ms`)
    .join("\n");
  process.stderr.write(`verify:performance failed\n${report}\n`);
  process.exitCode = 1;
} else {
  const report = budgets
    .map(({ name, meanMs, limitMs }) => `${name} ${meanMs.toFixed(4)}ms <= ${limitMs}ms`)
    .join("; ");
  process.stdout.write(`verify:performance passed (${report})\n`);
}
