import { createFetchy, FetchyError } from "@farooqarahim/fetchy-ts";
import { serializeError } from "./serialize-error.js";

const api = createFetchy({
  baseUrl: "https://api.example.com",
  headers: { authorization: "Bearer REDACT-ME" },
  timeout: 5_000
});

async function main(): Promise<void> {
  try {
    await api.get("/private", { searchParams: { token: "SHOULD-NOT-LEAK" } });
  } catch (err) {
    if (err instanceof FetchyError) {
      process.stdout.write(JSON.stringify(serializeError(err)) + "\n");
      return;
    }
    throw err;
  }
}

void main();
