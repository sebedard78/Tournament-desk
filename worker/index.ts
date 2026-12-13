/**
 * The deployed desk: the built app, the eShoe proxy, and the eShoe session.
 *
 * A browser cannot call eShoe directly — it sends no CORS headers — so the app
 * fetches `/eshoe-api/...` and `/eshoe-web/...` on its own origin and this
 * Worker forwards those two prefixes upstream. `/eshoe-auth` is the desk's own
 * API, and every other address is the built app from the ASSETS binding, with
 * SPA fallback for the desk's routes.
 */
import { deskApi } from "../eshoe-desk-api";
import { eshoeProxy } from "../eshoe-proxy";

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const auth = await deskApi(request);
      if (auth) return auth;

      const proxied = await eshoeProxy(request);
      if (proxied) return proxied;

      const response = await env.ASSETS.fetch(request);

      // The app shell is one small HTML file that names the current build, so
      // it must never sit in a cache: a stale copy pins an old build behind it.
      const type = response.headers.get("content-type") ?? "";
      if (!type.includes("text/html")) return response;

      const headers = new Headers(response.headers);
      headers.set("cache-control", "no-cache");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      return new Response(
        `The desk failed: ${error instanceof Error ? error.message : String(error)}`,
        { status: 500, headers: { "cache-control": "no-store" } },
      );
    }
  },
};
