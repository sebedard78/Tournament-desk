import type { CourtGame, GameFrames, GamePair } from "@/lib/gamepair";

/**
 * Browser client for eShoe's JSON API.
 *
 * eShoe sends no `Access-Control-Allow-Origin`, so a browser cannot call it
 * directly: requests go to `/eshoe-api`, which the Vite dev and preview
 * servers reverse-proxy to `https://nhpa-eshoe.com/api` (see `vite.config.ts`).
 * A static build needs that same path proxied by whatever serves it, or set
 * `VITE_ESHOE_API_BASE` to a host that already does.
 */
const DEFAULT_BASE = "/eshoe-api";
const TIMEOUT_MS = 15_000;

const BASE = (import.meta.env.VITE_ESHOE_API_BASE || DEFAULT_BASE).replace(
  /\/+$/,
  "",
);

type Sent = { ok: boolean; status: number; text: string };

/** One round trip, with the same timeout and abort plumbing everywhere. */
async function send(
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<Sent> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  try {
    const response = await fetch(`${BASE}/${path}`, {
      ...init,
      signal: controller.signal,
      headers: { Accept: "application/json", ...init.headers },
    });
    return {
      ok: response.ok,
      status: response.status,
      text: (await response.text()).trim(),
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      // Caller-initiated aborts are normal on unmount; a timeout is not.
      if (signal?.aborted) throw error;
      throw new Error(`eShoe did not answer within ${TIMEOUT_MS / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

/**
 * eShoe answers several failures with `200` and a bare sentence — for example
 * `TestConnection` replies `Error EventID 0 does not exist in eShoe`. Anything
 * that is not JSON is surfaced verbatim so the UI can show what the server
 * actually said instead of a generic network error.
 */
async function request<T>(
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const { ok, status, text } = await send(path, init, signal);

  if (!ok) throw new Error(`eShoe responded ${status} for ${path}`);
  if (!text.startsWith("[") && !text.startsWith("{")) {
    throw new Error(text || `eShoe sent an empty body for ${path}`);
  }
  return JSON.parse(text) as T;
}

function postJson<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return request<T>(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    signal,
  );
}

/** Every game drawn onto one court of a class, in draw order. */
export function courtGames(
  classId: number,
  court: number,
  signal?: AbortSignal,
): Promise<CourtGame[]> {
  return request<CourtGame[]>(`EventCourtGames/${classId}/${court}`, {}, signal);
}

/**
 * eShoe's JSON, and the client's names.
 *
 * The decompiled desktop client is C# and its models are PascalCase, which is
 * how `GamePair` is written — but ASP.NET serialises those same models as
 * **camelCase**. `GameStart` really sends `p1Points` and `frames`, not
 * `P1Points` and `Frames`, so reading the client's names straight off the
 * response leaves every field `undefined`. The wire shape is translated once,
 * here, instead of in each caller.
 *
 * `eventGUID` and `gameGUID` keep their capitals: that is the server's own
 * casing rather than a camelCase of anything.
 */
type WireFrame = {
  frameId: number;
  p1Ringers: string;
  p1Points: number;
  p1Score: number;
  shoes: number;
  p2Ringers: string;
  p2Points: number;
  p2Score: number;
};

type WirePair = {
  gameId: number;
  gameGUID: string;
  eventId: number;
  eventGUID: string;
  eventName: string;
  eventClassId: number;
  classCode: string;
  classDescription: string;
  reportedTime: string;
  timeOfPlay: string;
  game: number;
  court: string;
  approved: boolean;
  infoText: string;
  lastText: string;
  p1PlayerId: number;
  p1FullName: string;
  p1TeamId: number;
  p1Number: number;
  p1EntryAvg: number;
  p1Handicap: number;
  p1Shoes: number;
  p1Ringers: number;
  p1Points: number;
  p1Forfeit: boolean;
  p2PlayerId: number;
  p2FullName: string;
  p2TeamId: number;
  p2Number: number;
  p2EntryAvg: number;
  p2Handicap: number;
  p2Shoes: number;
  p2Ringers: number;
  p2Points: number;
  p2Forfeit: boolean;
  /** Absent until the first shoe is pitched. */
  frames?: WireFrame[] | null;
};

function toFrame(frame: WireFrame): GameFrames {
  return {
    FrameId: frame.frameId,
    P1Ringers: frame.p1Ringers,
    P1Points: frame.p1Points,
    P1Score: frame.p1Score,
    Shoes: frame.shoes,
    P2Ringers: frame.p2Ringers,
    P2Points: frame.p2Points,
    P2Score: frame.p2Score,
  };
}

function toPair(wire: WirePair): GamePair {
  return {
    GameId: wire.gameId,
    GameGUID: wire.gameGUID,
    EventId: wire.eventId,
    EventGUID: wire.eventGUID,
    EventName: wire.eventName,
    EventClassId: wire.eventClassId,
    ClassCode: wire.classCode,
    ClassDescription: wire.classDescription,
    ReportedTime: wire.reportedTime,
    TimeOfPlay: wire.timeOfPlay,
    Game: wire.game,
    Court: wire.court,
    Approved: wire.approved,
    InfoText: wire.infoText,
    LastText: wire.lastText,
    P1PlayerId: wire.p1PlayerId,
    P1FullName: wire.p1FullName,
    P1TeamId: wire.p1TeamId,
    P1Number: wire.p1Number,
    P1EntryAvg: wire.p1EntryAvg,
    P1Handicap: wire.p1Handicap,
    P1Shoes: wire.p1Shoes,
    P1Ringers: wire.p1Ringers,
    P1Points: wire.p1Points,
    P1Forfeit: wire.p1Forfeit,
    P2PlayerId: wire.p2PlayerId,
    P2FullName: wire.p2FullName,
    P2TeamId: wire.p2TeamId,
    P2Number: wire.p2Number,
    P2EntryAvg: wire.p2EntryAvg,
    P2Handicap: wire.p2Handicap,
    P2Shoes: wire.p2Shoes,
    P2Ringers: wire.p2Ringers,
    P2Points: wire.p2Points,
    P2Forfeit: wire.p2Forfeit,
    Frames: (wire.frames ?? []).map(toFrame),
  };
}

/**
 * Attach to a game and read its identity: players, court, class, approval.
 *
 * Named as an action rather than a query, so the board never polls it: it is
 * called once per game when that game is loaded, the way eShoe's own client
 * does it (`butLoad_Click` → `StartGame`), and once more only if the operator
 * presses Reload to re-read a stale frame list. Every scheduled refresh comes
 * from the public read-only page instead (`src/lib/eshoeWeb.ts`).
 */
export function startGame(
  gameId: number,
  gameGUID: string,
  signal?: AbortSignal,
): Promise<GamePair> {
  return request<WirePair>(`GameStart/${gameId}/${gameGUID}`, {}, signal).then(
    toPair,
  );
}

/**
 * The `CalledScore` enum, in the order eShoe defines it.
 *
 * These integers are what `GameAddScore` stores, so the labels must stay bound
 * to their values rather than to their position in the UI.
 */
export const CALLED_SCORES = [
  { value: 0, label: "No score", short: "0" },
  { value: 1, label: "1 point", short: "1" },
  { value: 2, label: "2 points", short: "2" },
  { value: 3, label: "1 ringer, 3", short: "R3" },
  { value: 4, label: "1 ringer, 4", short: "R4" },
  { value: 5, label: "2 ringers, 6", short: "2R" },
  { value: 6, label: "2 dead", short: "2D" },
  { value: 7, label: "2 dead, 1", short: "2D1" },
  { value: 8, label: "2 dead, 3", short: "2D3" },
  { value: 9, label: "4 dead", short: "4D" },
] as const;

/**
 * Record one called score for one player and get the game back.
 *
 * `AddScoreParams` is camelCase on the wire, unlike `ChangeFrameParams` and
 * `DeleteFrameParams`, which are PascalCase. That inconsistency is the
 * server's, and normalising it here would break the call.
 */
export function addScore(
  gameId: number,
  gameGUID: string,
  playerId: number,
  calledScore: number,
  signal?: AbortSignal,
): Promise<GamePair> {
  return postJson<WirePair>(
    "GameAddScore/",
    { gameId, gameGUID, playerId, calledScore },
    signal,
  ).then(toPair);
}

/**
 * Replace one player's call in one frame.
 *
 * `ChangeFrameParams` is **PascalCase**, while `AddScoreParams` and
 * `RemoveLastScoreParams` are camelCase. That inconsistency is the server's,
 * and matching it exactly is the only way the call works — normalising the keys
 * here would break it.
 */
export function changeFrame(
  gameId: number,
  gameGUID: string,
  frameId: number,
  playerId: number,
  calledScore: number,
  signal?: AbortSignal,
): Promise<GamePair> {
  return postJson<WirePair>(
    "GameChangeFrame/",
    {
      GameId: gameId,
      GameGUID: gameGUID,
      FrameId: frameId,
      PlayerId: playerId,
      CalledScore: calledScore,
    },
    signal,
  ).then(toPair);
}

/** Remove a frame outright. PascalCase again, for the same reason. */
export function deleteFrame(
  gameId: number,
  gameGUID: string,
  frameId: number,
  signal?: AbortSignal,
): Promise<GamePair> {
  return postJson<WirePair>(
    "GameDeleteFrame/",
    { GameId: gameId, GameGUID: gameGUID, FrameId: frameId },
    signal,
  ).then(toPair);
}

/** Remove the last score recorded in this game and get the game back. */
export function undoLastScore(
  gameId: number,
  gameGUID: string,
  signal?: AbortSignal,
): Promise<GamePair> {
  return postJson<WirePair>(
    "GameUndoLastScore/",
    { gameId, gameGUID },
    signal,
  ).then(toPair);
}

/**
 * Sign a game off.
 *
 * This route is the odd one out: it answers success/failure rather than a
 * `GamePair` (the desktop client returns an `int`), so the body is ignored and
 * only the HTTP status matters. `ApproveGameParams` is camelCase and carries
 * just the integer `gameId` — the GUID that authorises the other writes is not
 * required, and there is no un-approve route, so the UI asks twice.
 */
export async function approveGame(
  gameId: number,
  signal?: AbortSignal,
): Promise<void> {
  const { ok, status, text } = await send(
    "GameApprove/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId }),
    },
    signal,
  );
  if (!ok) throw new Error(`eShoe responded ${status} for GameApprove/ ${text}`.trim());
}
