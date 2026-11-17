/**
 * The shapes eShoe's `/api/` endpoints actually return.
 *
 * Names and types come from the decompiled Windows client, so the PascalCase
 * here is deliberate: it is the client's own model shape, not a house style.
 * eShoe's JSON is camelCase, so `src/lib/eshoeApi.ts` translates once at the
 * boundary — nothing else should read the wire names directly.
 */

/**
 * One frame — a pair of shoes per player — as carried in `GamePair.Frames`.
 *
 * `P1Ringers` / `P2Ringers` are **strings**: the server sends the rendered
 * marks ("O", "X", "O  O"), not a count. Anything arithmetic must come from
 * `P1Points` / `P1Score` instead.
 */
export type GameFrames = {
  FrameId: number;
  P1Ringers: string;
  P1Points: number;
  P1Score: number;
  Shoes: number;
  P2Ringers: string;
  P2Points: number;
  P2Score: number;
};

/** A live or finished game on a court, as returned by `GameStart` and friends. */
export type GamePair = {
  GameId: number;
  GameGUID: string;
  EventId: number;
  EventGUID: string;
  EventName: string;
  EventClassId: number;
  ClassCode: string;
  ClassDescription: string;
  /** ISO timestamps; the server serialises `DateTime` as text. */
  ReportedTime: string;
  TimeOfPlay: string;
  Game: number;
  Court: string;
  Approved: boolean;
  InfoText: string;
  LastText: string;
  P1PlayerId: number;
  P1FullName: string;
  P1TeamId: number;
  /** Draw position, not a court number. */
  P1Number: number;
  P1EntryAvg: number;
  P1Handicap: number;
  P1Shoes: number;
  P1Ringers: number;
  P1Points: number;
  P1Forfeit: boolean;
  P2PlayerId: number;
  P2FullName: string;
  P2TeamId: number;
  P2Number: number;
  P2EntryAvg: number;
  P2Handicap: number;
  P2Shoes: number;
  P2Ringers: number;
  P2Points: number;
  P2Forfeit: boolean;
  Frames: GameFrames[];
};

/** One row of a class draw, from `EventCourtGames`. */
export type CourtGame = {
  gameId: number;
  game: number;
  gameGUID: string;
};

export type Side = "P1" | "P2";

/**
 * Who is ahead, or `null` when it is level or someone forfeited.
 *
 * A tie is a real state mid-game, so it must not collapse into "player one is
 * leading" the way a simple `>` comparison would.
 */
export function leaderOf(pair: GamePair): Side | null {
  if (pair.P1Forfeit || pair.P2Forfeit) return null;
  if (pair.P1Points === pair.P2Points) return null;
  return pair.P1Points > pair.P2Points ? "P1" : "P2";
}

/**
 * Whether any shoe has been pitched in this game.
 *
 * The board needs this to tell "finished" from "not begun": both are absent
 * from the public games-in-progress page, and only one of them is over.
 */
export function hasStarted(pair: GamePair): boolean {
  return (
    pair.Frames.length > 0 ||
    shoesOnCourt(pair) > 0 ||
    pair.P1Points > 0 ||
    pair.P2Points > 0
  );
}

/**
 * The game's shoe count.
 *
 * Both players report the same figure; read whichever is populated so a
 * half-filled response still renders something truthful.
 */
export function shoesOnCourt(pair: GamePair): number {
  return pair.P1Shoes || pair.P2Shoes;
}

/** "Class A · Game 3 · Court 1" — the identity of a game, as eShoe orders it. */
export function pairLabel(pair: GamePair): string {
  return [
    pair.ClassCode ? `Class ${pair.ClassCode}` : pair.ClassDescription || null,
    `Game ${pair.Game}`,
    `Court ${pair.Court}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The terse line the desktop board prints under a match: court number, the
 * game's shoe count, then each player's ringers — `1. 40 18 19`.
 */
export function footLine(pair: GamePair): string {
  return `${pair.Court}. ${shoesOnCourt(pair)} ${pair.P1Ringers} ${pair.P2Ringers}`;
}

export type PairStatus = "final" | "live" | "waiting";

/**
 * Approved means the scorekeeper signed the game off. Before any shoes are
 * pitched there is nothing to show but the names.
 */
export function statusOf(pair: GamePair): PairStatus {
  if (pair.Approved) return "final";
  return shoesOnCourt(pair) > 0 || pair.Frames.length > 0 ? "live" : "waiting";
}

