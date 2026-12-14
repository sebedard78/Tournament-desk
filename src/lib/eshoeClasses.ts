/**
 * eShoe class setup from the desk.
 *
 * eShoe's setup pages need a login, and the browser cannot hold that session
 * itself: the cookies belong to `nhpa-eshoe.com`, and eShoe sends no CORS
 * headers. So the desk talks to `/eshoe-auth`, which signs in and reads eShoe's
 * pages. The session comes back in the `x-eshoe-jar` header, and this browser
 * keeps it, so the same cookie is never stored on the server.
 *
 * The class list is read from the public API, so it works without a sign-in.
 */
const DEFAULT_API = "/eshoe-api";
const AUTH = "/eshoe-auth";
const TIMEOUT_MS = 20_000;
const STORE_KEY = "nhpa.desk.eshoe.session.v1";

/** eShoe's session cookie, as the desk's own API hands it back. */
type StoredSession = { user: string; jar: string };

function readSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: unknown; jar?: unknown };
    if (typeof parsed.jar !== "string" || !parsed.jar) return null;
    return {
      user: typeof parsed.user === "string" ? parsed.user : "",
      jar: parsed.jar,
    };
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession | null): void {
  try {
    if (session) {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(STORE_KEY);
    }
  } catch {
    // Private mode: the session then lasts only for this page.
  }
}

const API = (import.meta.env.VITE_ESHOE_API_BASE || DEFAULT_API).replace(
  /\/+$/,
  "",
);

export type EshoeSessionState = {
  signedIn: boolean;
  /** The name eShoe prints in its header. */
  user: string;
};

/** One class as eShoe lists it. */
export type EshoeClassSummary = {
  eventClassId: number;
  code: string;
  name: string;
  shoes: number | null;
};

/** The values eShoe's class form takes. */
export type EshoeClassDraft = {
  code: string;
  name: string;
  /** `YYYY-MM-DDTHH:MM:SS`, or null to keep eShoe's time. */
  timeOfPlay: string | null;
  handicapPct: number;
  /** 1-8, eShoe's tie-break order. */
  tieBreaker: number;
  /** 1 round robin, 2 single, 3 double elimination. */
  pairing: number;
  /** 1 shoes, 2 points. */
  gameEnd: number;
  endAt: number;
  /** `1-2` or `1,2,3,4`, empty to clear them, null to keep eShoe's. */
  courts: string | null;
  /** `NN` any, `MX` mixed, `AM` men, or null to keep eShoe's. */
  division: string | null;
};

async function post<T>(
  path: string,
  body: unknown,
  timeoutMs = TIMEOUT_MS,
): Promise<T> {
  const stored = readSession();
  const headers: Record<string, string> = {
    "content-type": "application/json",
    // The desk's server takes a write only from this page. This header is
    // what it checks when a proxy has rewritten the host.
    "x-eshoe-desk": "1",
  };
  if (stored) headers["x-eshoe-jar"] = stored.jar;

  const response = await fetch(`${AUTH}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }

  // eShoe may set or clear a cookie during the call, so the session is taken
  // from every answer and kept for the next one.
  const jar = response.headers.get("x-eshoe-jar");
  const named =
    parsed && typeof parsed === "object"
      ? (parsed as { user?: unknown }).user
      : undefined;
  if (jar) {
    writeSession({
      user: typeof named === "string" && named ? named : (stored?.user ?? ""),
      jar,
    });
  } else if (response.status === 401) {
    writeSession(null);
  }

  if (!response.ok) {
    const error =
      parsed && typeof parsed === "object" && "error" in parsed
        ? String((parsed as { error: unknown }).error)
        : `The desk's eShoe session answered ${response.status}.`;
    throw new Error(error);
  }
  return parsed as T;
}

/** Whether this browser holds an eShoe session, and under what name. */
export async function eshoeSessionState(): Promise<EshoeSessionState> {
  const stored = readSession();
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (stored) headers["x-eshoe-jar"] = stored.jar;
    const response = await fetch(`${AUTH}/state`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(String(response.status));
    const state = (await response.json()) as EshoeSessionState;
    const jar = response.headers.get("x-eshoe-jar");
    if (state.signedIn && jar) {
      writeSession({ user: state.user, jar });
    } else if (!state.signedIn) {
      writeSession(null);
    }
    return state;
  } catch {
    // No server: the browser's own copy is the only answer there is.
    return stored
      ? { signedIn: true, user: stored.user }
      : { signedIn: false, user: "" };
  }
}

export async function signInToEshoe(
  username: string,
  password: string,
): Promise<EshoeSessionState> {
  return post<EshoeSessionState>("/login", { username, password });
}

export async function signOutOfEshoe(): Promise<EshoeSessionState> {
  try {
    return await post<EshoeSessionState>("/logout", {});
  } finally {
    writeSession(null);
  }
}

/** Every class eShoe has on an event. Public, so no sign-in is needed. */
export async function eshoeClassList(
  eventId: string,
  signal?: AbortSignal,
): Promise<EshoeClassSummary[]> {
  const id = eventId.trim();
  if (!/^\d{3,}$/.test(id)) return [];

  // eShoe sends no cache header with this list, so a browser can hold an old
  // copy and hide a class that was just added. A changing query and
  // `no-store` make every read ask eShoe again.
  const response = await fetch(
    `${API}/EventClasses/${id}?_=${Date.now()}`,
    {
      headers: { Accept: "application/json", "cache-control": "no-cache" },
      cache: "no-store",
      signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    throw new Error(`eShoe answered ${response.status} for event ${id}.`);
  }

  const wire = (await response.json()) as Array<{
    eventClassId?: number;
    classCode?: string | null;
    classDescription?: string | null;
    endAtShoesPoints?: number | null;
  }>;

  return wire
    .filter((entry) => typeof entry.eventClassId === "number")
    .map((entry) => ({
      eventClassId: entry.eventClassId as number,
      code: (entry.classCode ?? "").trim(),
      name: (entry.classDescription ?? entry.classCode ?? "").trim(),
      shoes:
        typeof entry.endAtShoesPoints === "number" && entry.endAtShoesPoints > 0
          ? entry.endAtShoesPoints
          : null,
    }));
}

/**
 * The classes eShoe shows on an event, read with the sign-in when there is one.
 *
 * Signed in, the list comes from the page eShoe shows the director, so a class
 * the desk just added is there even if the public API is slow to change. Signed
 * out, it comes from the public API.
 */
export async function eshoeClassListFresh(
  eventId: string,
  signedIn: boolean,
): Promise<EshoeClassSummary[]> {
  if (signedIn) {
    try {
      const answer = await post<{ classes?: EshoeClassSummary[] }>(
        "/list",
        { eventId },
        45_000,
      );
      if (Array.isArray(answer.classes) && answer.classes.length > 0) {
        return answer.classes;
      }
    } catch {
      // Fall through to the public read.
    }
  }
  return eshoeClassList(eventId);
}

/** One player on the eShoe event, as eShoe's players page shows them. */
export type EshoeEventPlayer = {
  eventPlayerId: number;
  /** The player's eShoe card number, which is the id the desk keeps. */
  card: string;
  name: string;
  /** The event team the player is on, or an empty string when none. */
  team?: string;
  division: string;
  entryPct: number | null;
  /** The class the player is in, or an empty string when none. */
  className: string;
};

/** One class as eShoe's own class form has it. */
export type EshoeClassDetail = {
  eventClassId: number;
  code: string;
  name: string;
  /** `YYYY-MM-DDTHH:MM:SS.000`, the shape eShoe's form posts. */
  timeOfPlay: string;
  handicapPct: number;
  /** 1-8, eShoe's tie-break order. */
  tieBreaker: number;
  pairing: number;
  /** 1 shoes, 2 points. */
  gameEnd: number;
  endAt: number;
  courts: string;
  division: string;
};

/**
 * The full setup of every class on an event, and every player on it.
 *
 * The public class list has only the code and the game end. The rest — the
 * time of play, the handicap, the tie-break, the pairing, the courts and the
 * division — needs the sign-in, because it lives on eShoe's class form.
 */
export async function eshoeClassDetails(
  eventId: string,
): Promise<{ details: EshoeClassDetail[]; players: EshoeEventPlayer[] }> {
  const answer = await post<{
    details?: EshoeClassDetail[];
    players?: EshoeEventPlayer[];
  }>("/class-details", { eventId: eventId.trim() }, 120_000);
  return {
    details: Array.isArray(answer.details) ? answer.details : [],
    players: Array.isArray(answer.players) ? answer.players : [],
  };
}

/** Every player on the eShoe event. Needs the sign-in. */
export async function eshoeEventPlayers(
  eventId: string,
): Promise<EshoeEventPlayer[]> {
  const answer = await post<{ players?: EshoeEventPlayer[] }>(
    "/players",
    { eventId: eventId.trim() },
    45_000,
  );
  return Array.isArray(answer.players) ? answer.players : [];
}

/**
 * Put players on the eShoe event, in the class the desk has them in.
 *
 * eShoe adds a player by opening its own add-player address, so one call goes
 * out per player. The answer holds eShoe's own list again, which is how the
 * desk knows a player arrived instead of trusting the call.
 */
export async function pushEshoePlayers(
  eventId: string,
  players: Array<{
    playerId: number;
    classId: number;
    division: string;
    /** Doubles: the team name eShoe puts on the player. */
    team?: string;
  }>,
): Promise<{
  added: number[];
  /** Players eShoe has, with a class on them. */
  placed: number[];
  failed: Array<{ playerId: number; error: string }>;
  players: EshoeEventPlayer[];
  /** What eShoe said when a team name would not stick. */
  teamProblems: string[];
  error?: string;
}> {
  // One call opens eShoe's add-player page per player, so a big entry list is
  // sent a few at a time. The deployed desk runs on a Worker, which allows only
  // 50 outgoing calls per request.
  const CHUNK = 8;
  const added: number[] = [];
  const placed: number[] = [];
  const failed: Array<{ playerId: number; error: string }> = [];
  const teamProblems: string[] = [];
  let onEvent: EshoeEventPlayer[] = [];
  let error: string | undefined;

  for (let start = 0; start < players.length; start += CHUNK) {
    const answer = await post<{
      added?: number[];
      placed?: number[];
      failed?: Array<{ playerId: number; error: string }>;
      players?: EshoeEventPlayer[];
      teamProblems?: string[];
      error?: string;
    }>("/push", {
      eventId: eventId.trim(),
      players: players.slice(start, start + CHUNK),
    }, 120_000);

    if (Array.isArray(answer.added)) added.push(...answer.added);
    if (Array.isArray(answer.placed)) placed.push(...answer.placed);
    if (Array.isArray(answer.failed)) failed.push(...answer.failed);
    if (Array.isArray(answer.teamProblems)) teamProblems.push(...answer.teamProblems);
    if (Array.isArray(answer.players)) onEvent = answer.players;
    if (answer.error) {
      error = answer.error;
      break;
    }
  }

  return { added, placed, failed, players: onEvent, teamProblems, error };
}

/** Add a class to eShoe (`eventClassId` 0) or change the one it names. */
export async function saveEshoeClass(
  eventId: string,
  eventClassId: number,
  draft: EshoeClassDraft,
): Promise<{ message: string; classes: EshoeClassSummary[] }> {
  const answer = await post<{
    ok: boolean;
    message: string;
    classes?: EshoeClassSummary[];
  }>(
    "/classes",
    {
      eventId: eventId.trim(),
      eventClassId,
      ...draft,
    },
    60_000,
  );
  return {
    message: answer.message,
    classes: Array.isArray(answer.classes) ? answer.classes : [],
  };
}

/**
 * Build the class's games in eShoe from the desk's draw.
 *
 * eShoe makes the whole round robin in one call. `rounds` 2 plays it twice,
 * which is the double round robin a small class uses. A class that already has
 * games stops this unless `replace` is set, which clears them first.
 */
export async function createEshoeGames(input: {
  eventId: string;
  code: string;
  name: string;
  courts: string;
  endAt: number;
  handicapPct: number;
  /** 1 single round robin, 2 double. */
  rounds: number;
  replace: boolean;
}): Promise<{ games: number; message: string }> {
  const answer = await post<{ ok?: boolean; games?: number; message?: string }>(
    "/games",
    {
      eventId: input.eventId.trim(),
      code: input.code.trim(),
      name: input.name.trim(),
      courts: input.courts.trim(),
      endAt: input.endAt,
      handicapPct: input.handicapPct,
      rounds: input.rounds,
      replace: input.replace,
    },
    120_000,
  );
  return {
    games: typeof answer.games === "number" ? answer.games : 0,
    message: answer.message || "The games are in eShoe.",
  };
}

/** The courts the draw uses, as eShoe writes them: `1-2` or `1,3,4`. */
export function courtText(klass: {
  games: Array<{ court: number }>;
}): string {
  const courts = [
    ...new Set(klass.games.map((game) => game.court).filter((court) => court > 0)),
  ].sort((a, b) => a - b);
  if (courts.length === 0) return "";
  if (courts.length === 1) return String(courts[0]);
  const run = courts.every(
    (court, index) => index === 0 || court === courts[index - 1] + 1,
  );
  return run ? `${courts[0]}-${courts[courts.length - 1]}` : courts.join(",");
}
