import { createFetchy, HttpError } from "@farooqarahim/fetchy-ts";

interface Repository {
  full_name: string;
  html_url: string;
  stargazers_count: number;
}

const api = createFetchy({
  baseUrl: "https://api.github.com",
  timeout: 10_000
});

async function main(): Promise<void> {
  const target = document.getElementById("out");
  if (!target) return;

  try {
    const repo = await api.get<Repository>("/repos/github/docs").json();
    target.textContent = JSON.stringify(repo, null, 2);
  } catch (err) {
    if (err instanceof HttpError) {
      target.textContent = `HTTP ${err.status}: ${err.message}`;
      return;
    }
    target.textContent = `Error: ${(err as Error).message}`;
  }
}

void main();
