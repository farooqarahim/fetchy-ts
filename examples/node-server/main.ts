import { createServer } from "node:http";
import { createFetchy, HttpError } from "@farooqarahim/fetchy-ts";

interface Repository {
  full_name: string;
  html_url: string;
  stargazers_count: number;
}

const upstream = createFetchy({
  baseUrl: "https://api.github.com",
  headers: {
    accept: "application/vnd.github+json",
    "user-agent": "fetchy-node-server-example"
  },
  timeout: 10_000
});

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost`);
  const [, route, owner, repo] = url.pathname.split("/");
  if (req.method !== "GET" || route !== "repos" || !owner || !repo) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
    return;
  }
  try {
    const repository = await upstream
      .get<Repository>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
      .json();
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(repository));
  } catch (err) {
    if (err instanceof HttpError) {
      res.writeHead(err.status, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: `upstream ${err.status}` }));
      return;
    }
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "upstream failure" }));
  }
});

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
server.listen(port, () => {
  process.stdout.write(`fetchy example listening on http://localhost:${port}\n`);
});
