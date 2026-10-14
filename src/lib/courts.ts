/**
 * Shared vocabulary for the court-assignment board.
 *
 * eShoe's "Court Assignment" page serves each entrant's whole draw — every
 * game, opponent and court — so the board can say where a player is headed
 * next instead of only what happens to be on a court this second. The types
 * here are what the UI consumes; the HTML parsing that fills them lives in
 * `src/convex/eshoe.ts`.
 */

import type { Match } from "./eshoe";

/** One game from a single player's draw. */
export type PlayerDrawGame = {
  game: number;
  opponent: string;
  court: number;
  /** "W" / "L" once eShoe posts a result; usually blank until the class ends. */
  result: string;
  /** Ringer percentage, which eShoe only fills in for the game in progress. */
  rgrPct: number | null;
};

/** One entrant of a class, straight off the entries table. */
export type ClassPlayer = {
  playerId: number;
  name: string;
  charter: string;
  division: string;
  entryPct: string;
  classLabel: string;
};

/** A matchup: the players eShoe has assigned to one court in one game. */
export type CourtMatch = {
  court: number;
  players: string[];
  /**
   * eShoe has a result or a ringer score for this game, so it has been started
   * (and may already be over). Unstarted games carry neither.
   */
  started: boolean;
};

/** Every matchup that shares a game number. */
export type DrawGame = {
  game: number;
  matches: CourtMatch[];
};

/** The whole draw for one class plus what is on the courts right now. */
export type CourtBoard = {
  eventId: number;
  eventClassId: number;
  /** Short class code eShoe prints, e.g. "A". */
  classLabel: string;
  /** Distinct courts this class uses, ascending. */
  courts: number[];
  /** Every game in the draw, in order. */
  games: DrawGame[];
  /** Highest game number; 0 when nothing is scheduled. */
  totalGames: number;
  /** Game eShoe reports a ringer score for, or null before play starts. */
  inProgressGame: number | null;
  players: ClassPlayer[];
};

/** The matchup on `court` for one game, or null when the court sits it out. */
export function matchOnCourt(
  board: CourtBoard,
  game: number | null,
  court: number,
): CourtMatch | null {
  if (game === null) return null;
  const drawGame = board.games.find((entry) => entry.game === game);
  return drawGame?.matches.find((match) => match.court === court) ?? null;
}

/**
 * The next game after `after` that puts a match on `court`. Courts are used by
 * turn, so this skips games the court sits out. Returns null at the end of the
 * rotation, and game 1 when `after` is null (nothing has started yet).
 */
export function nextGameOnCourt(
  board: CourtBoard,
  after: number | null,
  court: number,
): number | null {
  const floor = after ?? 0;
  for (const drawGame of board.games) {
    if (drawGame.game <= floor) continue;
    if (drawGame.matches.some((match) => match.court === court)) {
      return drawGame.game;
    }
  }
  return null;
}

/**
 * The last game `court` has begun, or null when it has not played yet.
 *
 * This is what keeps the board honest between games: the live feed only lists
 * games being scored right now, so a court sitting one out would otherwise look
 * like it had never played and be sent back to game 1.
 */
export function lastBegunGame(board: CourtBoard, court: number): number | null {
  let last: number | null = null;
  for (const drawGame of board.games) {
    const match = drawGame.matches.find((entry) => entry.court === court);
    if (match?.started) last = drawGame.game;
  }
  return last;
}

/** "A vs B" for a matchup, or an em dash when there is nobody to show. */
export function formatMatchup(match: CourtMatch | null): string {
  if (!match || match.players.length === 0) return "—";
  return match.players.join(" vs ");
}

/** How one court reads at a glance. */
export type CourtStatus = "live" | "next" | "final";

/** Where a single court stands: playing, up next, or out of games. */
export type CourtState = {
  court: number;
  /** Game on this court now, from eShoe's in-progress feed. */
  currentGame: number | null;
  current: CourtMatch | null;
  /** Live scores, present only while the feed reports this court playing. */
  live: Match | null;
  /** Last game eShoe has begun on this court, or null before its first. */
  lastBegunGame: number | null;
  /** The court's next game, or null once its rotation is done. */
  nextGame: number | null;
  next: CourtMatch | null;
  status: CourtStatus;
};

/**
 * Work out what every court is doing: the game on it now and the one after.
 *
 * `live` is eShoe's own "games in progress" list — the games being scored this
 * second, and the only place a live score comes from. For the moments between
 * games it says nothing, so how far each court has come is read from the draw
 * instead (see `lastBegunGame`), which is what lets "up next" move on.
 */
export function courtStates(board: CourtBoard, live: Match[]): CourtState[] {
  return board.courts.map((court) => {
    // The feed spans the whole event, so a court number alone is not enough:
    // another class may be playing on the same number. When eShoe has not yet
    // cleared a game it has finished, the later of the two is the one on court.
    let liveMatch: Match | null = null;
    for (const match of live) {
      if (match.court !== court) continue;
      if (board.classLabel && match.classLabel !== board.classLabel) continue;
      if (liveMatch === null || match.game > liveMatch.game) liveMatch = match;
    }
    const lastStarted = lastBegunGame(board, court);
    const reached = liveMatch ? liveMatch.game : lastStarted;
    const nextGame = nextGameOnCourt(board, reached, court);

    return {
      court,
      currentGame: liveMatch ? liveMatch.game : null,
      current: liveMatch ? matchOnCourt(board, liveMatch.game, court) : null,
      live: liveMatch,
      lastBegunGame: lastStarted,
      nextGame,
      next: matchOnCourt(board, nextGame, court),
      status: liveMatch ? "live" : nextGame !== null ? "next" : "final",
    };
  });
}
