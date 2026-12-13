/**
 * Reverse proxy for eShoe, for deployments that have a server to run it on.
 *
 * eShoe sends no `Access-Control-Allow-Origin`, so the browser can only reach
 * it through a same-origin path. Vite supplies that while developing (see
 * `vite.config.ts`); this module supplies the same two paths wherever the app
 * is actually served:
 *
 *   /eshoe-api/*  ->  https://www.nhpa-eshoe.com/api/*
 *   /eshoe-web/*  ->  https://www.nhpa-eshoe.com/*
 *
 * Deliberately runtime-agnostic — plain `Request`/`Response`/`fetch`, no Deno,
 * Node or Workers imports — so the same code works under `deno serve`, a Node
 * 18+ server, Bun, or a Worker.
 *
 * It returns `null` for any path it does not own, so the caller can fall
 * through to static assets.
 */
/**
 * Both targets use the `www` host: the bare host answers with a certificate for
 * its CDN (`*.sucuri.net`), which a runtime's TLS check refuses, so a proxy that
 * verified certificates could not reach it.
 */
const UPSTREAMS: Record<string, string> = {
  "/eshoe-api": "https://www.nhpa-eshoe.com/api",
  "/eshoe-web": "https://www.nhpa-eshoe.com",
};

const ALLOWED_METHODS = "GET, HEAD, POST";

/**
 * Hop-by-hop headers belong to a single connection and must not be forwarded.
 * `content-length` and `content-encoding` go too: the runtime hands back a
 * decoded body, so keeping either would describe the wrong payload.
 *
 * `origin` and `referer` describe *this* site, not the upstream request, so
 * they are dropped rather than passed off as eShoe's own — sending them on
 * could put a foreign origin in eShoe's CDN logs or trip its request checks.
 */
const DROP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
  "content-encoding",
  "origin",
  "referer",
]);

/** `/eshoe-api` and `/eshoe-api/…` match; `/eshoe-apix` does not. */
function upstreamFor(pathname: string): { prefix: string; target: string } | null {
  for (const [prefix, target] of Object.entries(UPSTREAMS)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return { prefix, target };
    }
  }
  return null;
}

/**
 * A same-origin POST is the only kind of write this proxy will carry.
 *
 * eShoe authorises writes with a GUID alone and has no authentication, so a
 * proxy that forwarded anything would let any page on the internet score games
 * through this deployment. Browsers always send `Origin` on POST, so checking
 * it costs nothing; requests with no `Origin` at all are non-browser clients.
 */
function isSameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

async function forward(
  request: Request,
  matched: { prefix: string; target: string },
): Promise<Response> {
  const url = new URL(request.url);
  const target = matched.target + url.pathname.slice(matched.prefix.length) + url.search;

  const headers = new Headers();
  request.headers.forEach((value, name) => {
    if (!DROP_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  });

  // `duplex` is required by Node's fetch when streaming a request body.
  const body =
    request.method === "POST" ? await request.arrayBuffer() : undefined;

  const response = await fetch(target, {
    method: request.method,
    headers,
    body,
    redirect: "follow",
  });

  const out = new Headers();
  response.headers.forEach((value, name) => {
    if (!DROP_HEADERS.has(name.toLowerCase())) out.set(name, value);
  });
  // Scores change every few seconds; a cached read would be a lie on a board.
  out.set("Cache-Control", "no-store");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: out,
  });
}

/**
 * Handles a request if it targets one of eShoe's paths, otherwise returns
 * `null` so the caller can serve the app instead.
 */
export async function eshoeProxy(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const matched = upstreamFor(url.pathname);
  if (!matched) return null;

  if (request.method === "OPTIONS") {
    // Answering without CORS headers is the point: it lets a same-origin call
    // proceed and makes a cross-site preflight fail.
    return new Response(null, { status: 204, headers: { Allow: ALLOWED_METHODS } });
  }

  if (!ALLOWED_METHODS.includes(request.method)) {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: ALLOWED_METHODS },
    });
  }

  if (request.method === "POST" && !isSameOrigin(request, url)) {
    return new Response("Cross-origin writes are not proxied", { status: 403 });
  }

  try {
    return await forward(request, matched);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(`eShoe proxy failed: ${message}`, { status: 502 });
  }
}
