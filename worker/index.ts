/**
 * The deployed desk: the built app, the eShoe proxy, the eShoe session, and
 * the leaderboard's live refresh.
 *
 * A browser cannot call eShoe directly — it sends no CORS headers — so the app
 * fetches `/eshoe-api/...` and `/eshoe-web/...` on its own origin and this
 * Worker forwards those two prefixes upstream. `/eshoe-auth` is the desk's own
 * API, and every other address is the built app from the ASSETS binding, with
 * SPA fallback for the desk's routes.
 *
 * When a game is approved, the scoring site calls `/api/realtime/ping` with the
 * event id. This Worker broadcasts `refresh` to the event's leaderboard room.
 * The leaderboard asks for its realtime ticket through a signed-in Freebuff
 * session; without sign-in it still reads when opened or refreshed by hand.
 */
import { createFreebuffAuth, isSameOriginRequest } from "@freebuff/auth";
import {
  createRealtimeTicket,
  publishRealtime,
} from "../freebuff-realtime/server.js";
import { deskApi } from "../eshoe-desk-api";
import { eshoeProxy } from "../eshoe-proxy";

type RealtimeBinding = {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
};

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  FREEBUFF_CLIENT_ID?: string;
  FREEBUFF_ISSUER?: string;
  APP_ORIGIN?: string;
  REALTIME?: RealtimeBinding;
};

const ROOM_PATTERN = /^desk:event:\d+$/;

let authInstance: ReturnType<typeof createFreebuffAuth> | undefined;
let wrapped: ((request: Request) => Promise<Response>) | undefined;

function authFor(env: Env) {
  if (!env.FREEBUFF_CLIENT_ID || !env.APP_ORIGIN) return null;
  authInstance ??= createFreebuffAuth({
    clientId: env.FREEBUFF_CLIENT_ID,
    issuer: env.FREEBUFF_ISSUER,
    baseUrl: env.APP_ORIGIN,
  });
  return authInstance;
}

async function leaderboardSignal(
  request: Request,
  env: Env,
  auth: ReturnType<typeof createFreebuffAuth> | null,
): Promise<Response | null> {
  const url = new URL(request.url);

  // One-use realtime ticket for the leaderboard. Any signed-in Freebuff user
  // may follow an event room: rooms carry only a refresh signal, never scores,
  // and standings are public on eShoe.
  if (url.pathname === "/api/realtime/ticket") {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (!auth) {
      return Response.json(
        { error: "Realtime is not configured" },
        { status: 503 },
      );
    }
    if (!env.APP_ORIGIN || !isSameOriginRequest(request, env.APP_ORIGIN)) {
      return new Response(null, { status: 403 });
    }

    const user = await auth.getUser(request);
    if (!user) {
      return Response.json(
        { error: "Sign in required" },
        { status: 401, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const room =
      body &&
      typeof body === "object" &&
      typeof (body as { room?: unknown }).room === "string"
        ? (body as { room: string }).room
        : "";
    if (!ROOM_PATTERN.test(room)) {
      return Response.json({ error: "Invalid room" }, { status: 400 });
    }

    try {
      const ticket = await createRealtimeTicket(env, {
        room,
        userId: user.sub,
        origin: env.APP_ORIGIN,
        publish: false,
        presence: false,
      });
      return Response.json(ticket, {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch {
      return Response.json({ error: "Realtime unavailable" }, { status: 503 });
    }
  }

  // The scoring site calls this server to server after a game is approved.
  // Browsers send Origin, so a browser page from another site cannot use it.
  if (url.pathname === "/api/realtime/ping") {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const origin = request.headers.get("origin");
    if (
      origin &&
      (!env.APP_ORIGIN || !isSameOriginRequest(request, env.APP_ORIGIN))
    ) {
      return new Response(null, { status: 403 });
    }
    if (!env.REALTIME) {
      return Response.json(
        { error: "Realtime is not configured" },
        { status: 503 },
      );
    }

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const raw =
      body && typeof body === "object"
        ? (body as { eventId?: unknown }).eventId
        : undefined;
    const eventId =
      typeof raw === "string" || typeof raw === "number"
        ? String(raw).trim()
        : "";
    if (!/^\d+$/.test(eventId)) {
      return Response.json({ error: "Invalid event id" }, { status: 400 });
    }

    try {
      await publishRealtime(env, {
        room: `desk:event:${eventId}`,
        event: "refresh",
        data: { at: Date.now() },
      });
    } catch {
      return Response.json({ error: "Realtime unavailable" }, { status: 503 });
    }
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  return null;
}

async function handle(
  request: Request,
  env: Env,
  auth: ReturnType<typeof createFreebuffAuth> | null,
): Promise<Response> {
  try {
    const signal = await leaderboardSignal(request, env, auth);
    if (signal) return signal;

    const authReply = await deskApi(request);
    if (authReply) return authReply;

    const proxied = await eshoeProxy(request);
    if (proxied) return proxied;

    const response = await env.ASSETS.fetch(request);

    // The app shell is one small HTML file that names the current build, so it
    // must never sit in a cache: a stale copy pins an old build behind it.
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
}

function app(env: Env) {
  const auth = authFor(env);
  if (!auth) return (request: Request) => handle(request, env, null);
  wrapped ??= auth.wrap((request: Request) => handle(request, env, auth));
  return wrapped;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return app(env)(request);
  },
};
