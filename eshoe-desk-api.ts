/**
 * The `/eshoe-auth` API of the desk, as plain `Request`/`Response`.
 *
 * This is the one implementation of the desk's eShoe endpoints: the Vite
 * middleware in `eshoe-session.ts` runs it in development and the Worker in
 * `worker/index.ts` runs it once the desk is deployed. A browser cannot hold
 * eShoe's own cookies, so the session travels in and out of here in the
 * `x-eshoe-jar` header, which the desk's client keeps between calls.
 */
import {
  addEshoePlayer,
  assignEshoePlayers,
  createEshoeGames,
  eshoeClassDetails,
  eshoeEventPlayers,
  eshoeSessionClassList,
  parseSession,
  saveEshoeClass,
  setEshoeTeam,
  serializeSession,
  sessionState,
  signIn,
  signOut,
  verifySession,
  type EshoeSession,
  type EventPlayerRow,
} from "./eshoe-core";

const PREFIX = "/eshoe-auth";
const MAX_BODY = 16_384;

function reply(
  status: number,
  body: unknown,
  session: EshoeSession,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      // The session goes back to the desk's own page on every answer, because
      // eShoe may set or clear a cookie during the call.
      "x-eshoe-jar": serializeSession(session),
    },
  });
}

function loggedOut(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/**
 * A write must come from this desk, not from another site.
 *
 * Three things make this less simple than comparing two strings:
 *
 *  - A preview server sits behind a proxy that rewrites `Host`, so `Origin`
 *    and `Host` disagree even for the desk's own calls.
 *  - `Sec-Fetch-Site` is the reliable answer, but not every browser sends it.
 *  - So the desk's script also sends `x-eshoe-desk`. A browser will not send
 *    a header that is not allowed by CORS without checking first, and this
 *    server allows no origin, so a call carrying it came from the desk.
 *
 * Any one of the three is enough; a cross-site form post has none of them.
 */
function sameOrigin(request: Request): boolean {
  if (request.headers.get("x-eshoe-desk") === "1") return true;

  const site = request.headers.get("sec-fetch-site") ?? "";
  if (site) {
    return site === "same-origin" || site === "same-site" || site === "none";
  }

  const origin = request.headers.get("origin");
  if (!origin) return true;

  const hosts = new Set<string>();
  for (const value of [
    request.headers.get("host"),
    request.headers.get("x-forwarded-host"),
    request.headers.get("x-original-host"),
  ]) {
    if (!value) continue;
    hosts.add(value.split(":")[0].trim().toLowerCase());
  }

  try {
    return hosts.has(new URL(origin).hostname.toLowerCase());
  } catch {
    return false;
  }
}

function number(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Handles a request if it targets `/eshoe-auth`, otherwise returns `null` so
 * the caller can serve the app.
 */
export async function deskApi(
  request: Request,
  fallbackSession?: EshoeSession,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) {
    return null;
  }
  const path = url.pathname.slice(PREFIX.length);

  const session = parseSession(request.headers.get("x-eshoe-jar"));
  const carried = Boolean(session.user || session.jar.size > 0);
  if (!carried && fallbackSession) {
    session.user = fallbackSession.user;
    session.jar = new Map(fallbackSession.jar);
  }

  if (request.method === "GET" && path === "/state") {
    // A session eShoe no longer honours is reported as signed out, so the desk
    // asks for a sign-in instead of failing every later call.
    if (session.user) await verifySession(session);
    return reply(200, sessionState(session), session);
  }

  if (request.method !== "POST") {
    return loggedOut(405, "Method not allowed");
  }

  if (!sameOrigin(request)) {
    return loggedOut(403, "Cross-origin writes are not proxied");
  }

  let body: Record<string, unknown> = {};
  try {
    const text = (await request.text()).trim();
    if (text.length > MAX_BODY) throw new Error("That request is too large.");
    if (text) {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object") {
        throw new Error("That request is not JSON.");
      }
      body = parsed as Record<string, unknown>;
    }
  } catch (error) {
    return loggedOut(
      400,
      error instanceof Error ? error.message : "That request is not JSON.",
    );
  }

  if (path === "/login") {
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (!username || !password) {
      return reply(
        400,
        { error: "Enter your eShoe username and password." },
        session,
      );
    }
    try {
      return reply(200, await signIn(session, username, password), session);
    } catch (caught) {
      return reply(
        401,
        {
          error:
            caught instanceof Error ? caught.message : "eShoe did not sign in.",
        },
        session,
      );
    }
  }

  if (path === "/logout") {
    try {
      await signOut(session);
    } catch {
      // A failed sign-out still drops the session below.
    }
    session.jar = new Map();
    session.user = "";
    return reply(200, sessionState(session), session);
  }

  const failure = (caught: unknown, fallback: string) => {
    const message = caught instanceof Error ? caught.message : fallback;
    const status =
      message.includes("Sign in") || message.includes("session") ? 401 : 400;
    return reply(status, { error: message }, session);
  };

  if (path === "/list") {
    const eventId = number(body.eventId, 0);
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    try {
      return reply(
        200,
        { classes: await eshoeSessionClassList(session, eventId) },
        session,
      );
    } catch (caught) {
      return failure(caught, "eShoe did not list the classes.");
    }
  }

  if (path === "/class-details") {
    const eventId = number(body.eventId, 0);
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    try {
      const details = await eshoeClassDetails(session, eventId);
      let players: EventPlayerRow[] = [];
      try {
        players = await eshoeEventPlayers(session, eventId);
      } catch {
        players = [];
      }
      return reply(200, { details, players }, session);
    } catch (caught) {
      return failure(caught, "eShoe did not list the classes.");
    }
  }

  if (path === "/players") {
    const eventId = number(body.eventId, 0);
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    try {
      return reply(
        200,
        { players: await eshoeEventPlayers(session, eventId) },
        session,
      );
    } catch (caught) {
      return failure(caught, "eShoe did not list the players.");
    }
  }

  if (path === "/push") {
    const eventId = number(body.eventId, 0);
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    const asked = Array.isArray(body.players) ? body.players : [];
    const wanted: number[] = [];
    const classOf = new Map<number, number>();
    const teamOf = new Map<number, string>();
    const trouble = new Map<number, string>();
    let ended = "";

    // A player eShoe already has in a class needs no second add: the add form
    // would leave the class empty again. Only the team may still be missing.
    let onEvent: EventPlayerRow[] = [];
    try {
      onEvent = await eshoeEventPlayers(session, eventId);
    } catch {
      onEvent = [];
    }
    const known = new Map(
      onEvent
        .filter((row) => row.className.trim() !== "")
        .map((row) => [Number(row.card), row] as const),
    );
    const touched: number[] = [];

    for (const raw of asked.slice(0, 200)) {
      const entry = (raw ?? {}) as Record<string, unknown>;
      const playerId = number(entry.playerId, 0);
      if (playerId <= 0) continue;
      const classId = number(entry.classId, 0);
      wanted.push(playerId);
      classOf.set(playerId, classId);
      const team = String(entry.team ?? "").trim();
      if (team) teamOf.set(playerId, team);
      if (known.has(playerId)) continue;
      touched.push(playerId);
      try {
        await addEshoePlayer(
          session,
          eventId,
          playerId,
          classId,
          String(entry.division ?? "1").trim() || "1",
        );
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : "eShoe did not take the player.";
        trouble.set(playerId, message);
        if (
          message.includes("Sign in again") ||
          message.includes("Sign in to eShoe")
        ) {
          ended = message;
          break;
        }
      }
    }

    // The add address leaves the class empty, so each class is saved after.
    if (!ended) {
      const byClass = new Map<number, number[]>();
      for (const playerId of touched) {
        const classId = classOf.get(playerId) ?? 0;
        if (classId <= 0 || trouble.has(playerId)) continue;
        const list = byClass.get(classId) ?? [];
        list.push(playerId);
        byClass.set(classId, list);
      }
      for (const [classId, ids] of byClass) {
        try {
          await assignEshoePlayers(session, eventId, classId, ids);
        } catch (caught) {
          const message =
            caught instanceof Error
              ? caught.message
              : "eShoe did not save the class.";
          for (const playerId of ids) trouble.set(playerId, message);
          if (message.includes("Sign in again")) {
            ended = message;
            break;
          }
        }
      }
    }

    // eShoe answers the players page even when it ignores the player, so the
    // only proof that a player arrived is the player being in its own list.
    if (!ended) {
      try {
        onEvent = await eshoeEventPlayers(session, eventId);
      } catch {
        // The list read before the add still names who eShoe has.
      }
    }

    // A doubles team is a team on the event, not just two players: eShoe keeps
    // the name on each player, so both partners get it.
    const teamProblems: string[] = [];
    if (!ended && teamOf.size > 0) {
      const byCard = new Map(
        onEvent.map((row) => [Number(row.card), row] as const),
      );
      let changed = false;
      for (const [playerId, team] of teamOf) {
        const row = byCard.get(playerId);
        if (!row || row.team.trim().toLowerCase() === team.toLowerCase()) {
          continue;
        }
        try {
          await setEshoeTeam(session, eventId, row.eventPlayerId, team, row.division);
          changed = true;
        } catch (caught) {
          const message =
            caught instanceof Error ? caught.message : "eShoe did not take the team.";
          if (teamProblems.length < 2) {
            teamProblems.push(`${row.name || playerId}: ${message}`);
          }
          if (message.includes("Sign in again")) {
            ended = message;
            break;
          }
        }
      }
      if (changed) {
        try {
          onEvent = await eshoeEventPlayers(session, eventId);
        } catch {
          // The old list still proves who is on the event.
        }
      }
    }
    const present = new Map(
      onEvent.map((row) => [Number(row.card), row.className] as const),
    );
    const added = wanted.filter((playerId) => present.has(playerId));
    const placed = wanted.filter(
      (playerId) =>
        present.has(playerId) && Boolean(present.get(playerId)?.trim()),
    );
    const failed = wanted
      .filter(
        (playerId) =>
          !present.has(playerId) || !present.get(playerId)?.trim(),
      )
      .map((playerId) => ({
        playerId,
        error: present.has(playerId)
          ? trouble.get(playerId) ?? "eShoe has the player but gave it no class."
          : trouble.get(playerId) ??
            "eShoe did not list this player after the add.",
      }));

    return reply(
      200,
      {
        ok: failed.length === 0,
        added,
        placed,
        failed,
        players: onEvent,
        teamProblems,
        error: ended || undefined,
      },
      session,
    );
  }

  if (path === "/classes") {
    const eventId = number(body.eventId, 0);
    const eventClassId = Math.max(0, number(body.eventClassId, 0));
    const code = String(body.code ?? "").trim();
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    if (!code) {
      return reply(400, { error: "A class needs a code." }, session);
    }

    try {
      const saved = await saveEshoeClass(session, {
        eventId,
        eventClassId,
        code,
        name: String(body.name ?? code).trim() || code,
        timeOfPlay:
          typeof body.timeOfPlay === "string" ? body.timeOfPlay : null,
        handicapPct: Math.min(100, Math.max(0, number(body.handicapPct, 0))),
        tieBreaker: Math.min(8, Math.max(1, number(body.tieBreaker, 5))),
        pairing: Math.min(3, Math.max(1, number(body.pairing, 1))),
        gameEnd: number(body.gameEnd, 1) === 2 ? 2 : 1,
        endAt: Math.min(100, Math.max(0, number(body.endAt, 40))),
        courts: typeof body.courts === "string" ? body.courts : null,
        division: typeof body.division === "string" ? body.division : null,
      });
      return reply(
        200,
        { ok: true, message: saved.message, classes: saved.classes },
        session,
      );
    } catch (caught) {
      return failure(caught, "eShoe did not save the class.");
    }
  }

  if (path === "/games") {
    const eventId = number(body.eventId, 0);
    if (eventId <= 0) {
      return reply(400, { error: "Set the eShoe event id first." }, session);
    }
    try {
      const built = await createEshoeGames(session, {
        eventId,
        code: String(body.code ?? "").trim(),
        name: String(body.name ?? "").trim(),
        courts: String(body.courts ?? "").trim(),
        endAt: Math.min(100, Math.max(0, number(body.endAt, 0))),
        handicapPct: Math.min(100, Math.max(0, number(body.handicapPct, 0))),
        rounds: number(body.rounds, 1) === 2 ? 2 : 1,
        replace: body.replace === true,
      });
      return reply(
        200,
        { ok: true, message: built.message, games: built.games },
        session,
      );
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : "eShoe did not build the games.";
      // Games already on eShoe are not a failure, they are a decision.
      if (message.includes("already has")) {
        return reply(409, { error: message }, session);
      }
      return failure(caught, "eShoe did not build the games.");
    }
  }

  return reply(404, { error: "Unknown route" }, session);
}
