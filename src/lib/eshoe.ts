/**
 * Shared vocabulary for the scoreboard.
 *
 * The raw data comes from the NHPA eShoe site (see `src/convex/eshoe.ts`),
 * which answers with server-rendered HTML fragments. Everything here is the
 * shape the UI actually consumes, plus the two helpers that turn a flat list
 * of pitcher rows into the match cards the UI renders.
 */

/** A single row of the "Games in Progress" table: one pitcher on one court. */
export type GameRow = {
  classLabel: string;
  game: number;
  court: number;
  player: string;
  shoes: number;
  rgrs: number;
  score: number;
};

/** One head-to-head game: every pitcher sharing class + game + court. */
export type Match = {
  key: string;
  classLabel: string;
  game: number;
  court: number;
  players: GameRow[];
};

export type EventClass = {
  id: number;
  name: string;
  playAt: string;
};

export type EventInfo = {
  eventId: number;
  /** `null` when eShoe does not recognise the id. */
  name: string | null;
  classes: EventClass[];
};

export type EventSummary = {
  id: number;
  date: string;
  name: string;
  status: string;
  city: string;
  charter: string;
  type: string;
};

export type EventPage = {
  events: EventSummary[];
  page: number;
  hasMore: boolean;
};

/** One line of an event leaderboard. */
export type LeaderboardRow = {
  rank: number;
  player: string;
  /** Two-letter home code as eShoe prints it; empty when there is none. */
  state: string;
  won: number;
  lost: number;
  /** Ringer percentage; `null` when eShoe has not calculated one yet. */
  rgrPct: number | null;
};

/** Standings for a single class within an event. */
export type LeaderboardSection = {
  code: string;
  name: string;
  rows: LeaderboardRow[];
};

export type Leaderboard = {
  eventId: number;
  sections: LeaderboardSection[];
};

/** Seconds between score refreshes. The brief asks for "every few seconds". */
export const REFRESH_SECONDS = 5;

/** Seconds each class stays on the leaderboard before it rotates to the next. */
export const LEADERBOARD_ROTATE_SECONDS = 10;

/** The event id from the brief, used when nothing is selected yet. */
export const DEFAULT_EVENT_ID = 4826006;

/** Deep link back to the page this app reads from. */
export function sourceUrl(eventId: number, eventClassId = 0) {
  return `https://www.nhpa-eshoe.com/Home/FeaturedEvents/GamesInProgress?EventId=${eventId}&EventClassId=${eventClassId}`;
}

/** "Class A · Game 1 · Court 2" — the identity of a single match. */
export function matchLabel(match: Match) {
  return [
    match.classLabel ? `Class ${match.classLabel}` : null,
    `Game ${match.game}`,
    `Court ${match.court}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Group flat pitcher rows into matches, preserving the order eShoe returns
 * them in so cards never shuffle between refreshes.
 */
export function groupMatches(rows: GameRow[]): Match[] {
  const ordered: Match[] = [];
  const byKey = new Map<string, Match>();

  for (const row of rows) {
    const key = `${row.classLabel}·${row.game}·${row.court}`;
    let match = byKey.get(key);
    if (!match) {
      match = {
        key,
        classLabel: row.classLabel,
        game: row.game,
        court: row.court,
        players: [],
      };
      byKey.set(key, match);
      ordered.push(match);
    }
    match.players.push(row);
  }

  return ordered;
}

/** Distinct game numbers present in a set of rows, ascending. */
export function gameNumbers(rows: GameRow[]): number[] {
  return [...new Set(rows.map((row) => row.game))].sort((a, b) => a - b);
}

/** Highest score in a match, or `null` when the match is empty or tied. */
export function leaderScore(match: Match): number | null {
  if (match.players.length < 2) return null;
  let best = -Infinity;
  let tied = false;
  for (const player of match.players) {
    if (player.score > best) {
      best = player.score;
      tied = false;
    } else if (player.score === best) {
      tied = true;
    }
  }
  return tied ? null : best;
}
