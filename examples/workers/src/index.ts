import { createFetchy, HttpError } from "@farooqarahim/fetchy-ts";
import { withRetry } from "@farooqarahim/fetchy-ts/retry";

interface Env {
  UPSTREAM_BASE_URL: string;
  UPSTREAM_TOKEN: string;
}

interface UpstreamResponse {
  id: string;
  payload: unknown;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const upstream = withRetry(
      createFetchy({
        baseUrl: env.UPSTREAM_BASE_URL,
        headers: { authorization: `Bearer ${env.UPSTREAM_TOKEN}` },
        timeout: 5_000
      }),
      { attempts: 3, retryOnTimeout: true }
    );

    const url = new URL(request.url);
    try {
      const data = await upstream
        .get<UpstreamResponse>(url.pathname + url.search)
        .json();
      return Response.json(data);
    } catch (err) {
      if (err instanceof HttpError) {
        return new Response(
          JSON.stringify({ error: `upstream ${err.status}` }),
          {
            status: err.status >= 500 ? 502 : err.status,
            headers: { "content-type": "application/json" }
          }
        );
      }
      return new Response(
        JSON.stringify({ error: "upstream failure" }),
        { status: 502, headers: { "content-type": "application/json" } }
      );
    }
  }
};
