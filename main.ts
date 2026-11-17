import { Hono } from "hono";
import { serveStatic } from "hono/deno";
import { eshoeProxy } from "./eshoe-proxy.ts";

const app = new Hono();

// eShoe sends no CORS headers, so the browser reaches it through these
// same-origin paths. Vite proxies the same two paths while developing; this is
// the production half of that arrangement. See `eshoe-proxy.ts`.
for (const path of ["/eshoe-api/*", "/eshoe-web/*"]) {
  app.all(path, async (c) => (await eshoeProxy(c.req.raw)) ?? c.notFound());
}

// 1) Serve anything in /assets/**
app.use("/assets/*", serveStatic({ root: "./dist/assets" }));

// 2) Catch *all* other files in dist (CSS, JS, images, etc.)
app.use("*", serveStatic({ root: "./dist" }));

// 3) Fallback to index.html for the SPA
app.get("*", serveStatic({ path: "./dist/index.html" }));

Deno.serve(app.fetch);
