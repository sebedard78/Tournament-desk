/**
 * The dev-and-preview server for `/eshoe-auth`.
 *
 * The endpoints themselves live in `eshoe-desk-api.ts`, which the deployed
 * Worker runs as well. This module only connects them to a Vite middleware
 * server, and keeps the session in the machine's temp folder so that a restart
 * of the dev server does not throw the director out.
 *
 * The password is never written anywhere. The temp file holds eShoe's session
 * cookie and the name eShoe prints, and it is cleared on sign-out.
 */
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Plugin } from "vite";
import { deskApi } from "./eshoe-desk-api";
import {
  parseSession,
  serializeSession,
  type EshoeSession,
} from "./eshoe-core";

const PREFIX = "/eshoe-auth";
const SESSION_FILE = join(tmpdir(), "eshoe-session.json");

function savedSession(): EshoeSession {
  try {
    return parseSession(readFileSync(SESSION_FILE, "utf8"));
  } catch {
    return parseSession(null);
  }
}

function rememberSession(session: EshoeSession): void {
  try {
    writeFileSync(SESSION_FILE, serializeSession(session), { mode: 0o600 });
  } catch {
    // The session still works for this server run when the folder is closed.
  }
}

async function bodyOf(request: IncomingMessage): Promise<Uint8Array | undefined> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function asRequest(
  request: IncomingMessage,
  body: Uint8Array | undefined,
): Request {
  const host = String(request.headers.host ?? "localhost");
  const url = new URL(request.url ?? "/", `http://${host}`);
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) value.forEach((one) => headers.append(name, one));
    else if (typeof value === "string") headers.set(name, value);
  }
  const init = {
    method: request.method ?? "GET",
    headers,
  } as RequestInit;
  if (body) init.body = body;
  return new Request(url, init);
}

async function answerFor(request: IncomingMessage): Promise<Response | null> {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) {
    return null;
  }
  // The client carries the session as a header; the temp file is the fallback
  // for a browser that has not been signed in through the desk yet.
  return deskApi(asRequest(request, await bodyOf(request)), savedSession());
}

/** Write a `Response` back through a Node response. */
async function writeBack(
  response: ServerResponse,
  answer: Response,
): Promise<void> {
  response.statusCode = answer.status;
  answer.headers.forEach((value, name) => {
    if (name === "x-eshoe-jar") {
      rememberSession(parseSession(value));
      return;
    }
    response.setHeader(name, value);
  });
  response.end(Buffer.from(await answer.arrayBuffer()));
}

/** The Vite plugin that serves `/eshoe-auth` in dev and preview. */
export function eshoeSessionPlugin(): Plugin {
  const middleware = (
    request: IncomingMessage,
    response: ServerResponse,
    next: (error?: unknown) => void,
  ) => {
    answerFor(request)
      .then(async (answer) => {
        if (!answer) {
          next();
          return;
        }
        await writeBack(response, answer);
      })
      .catch((error: unknown) => {
        if (response.headersSent) return;
        response.statusCode = 502;
        response.setHeader("content-type", "application/json; charset=utf-8");
        response.end(
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      });
  };

  return {
    name: "eshoe-session",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
