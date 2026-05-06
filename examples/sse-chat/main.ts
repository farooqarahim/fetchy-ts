import { createFetchy } from "@farooqarahim/fetchy-ts";
import { sse } from "@farooqarahim/fetchy-ts/sse";

const api = createFetchy({
  baseUrl: "http://localhost:4000",
  timeout: 30_000
});

async function main(): Promise<void> {
  process.stdout.write("streaming chat response…\n");
  for await (const event of sse(api, "/chat/stream")) {
    if (event.event === "done") break;
    process.stdout.write(event.data);
  }
  process.stdout.write("\n");
}

main().catch((err: unknown) => {
  process.stderr.write(`error: ${(err as Error).message}\n`);
  process.exit(1);
});
