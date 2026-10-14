/**
 * Pure parsers for eShoe's court-assignment pages.
 *
 * Kept free of Convex and browser imports so the action in `courts.ts` can do
 * the fetching while the markup handling stays testable on its own. Everything
 * here takes an HTML fragment and returns plain objects.
 */

import type {
  ClassPlayer,
  CourtBoard,
  DrawGame,
  PlayerDrawGame,
} from "../lib/courts";

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2f;/gi, "/");
}

/** Strip tags, decode entities and collapse whitespace. */
function text(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

/** Every `<tr>` in a fragment, split into its `<td>` inner markup. */
function tableRows(html: string): string[][] {
  const rows: string[][] = [];
  const rowPattern = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let row: RegExpExecArray | null;
  while ((row = rowPattern.exec(html)) !== null) {
    const cells: string[] = [];
    const cellPattern = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let cell: RegExpExecArray | null;
    while ((cell = cellPattern.exec(row[1])) !== null) {
      cells.push(cell[1]);
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

function toInteger(html: string): number {
  const digits = text(html).replace(/[^0-9-]/g, "");
  if (!digits || digits === "-") return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The entries table for a class: card id, name, charter, division, entry
 * percentage and class. The header row uses `<th>`, so it never reaches here.
 */
export function parseRoster(html: string): ClassPlayer[] {
  const players: ClassPlayer[] = [];
  const seen = new Set<number>();

  for (const cells of tableRows(html)) {
    if (cells.length < 7) continue;
    const playerId = toInteger(cells[1]);
    const name = text(cells[2]);
    if (playerId <= 0 || !name || seen.has(playerId)) continue;
    seen.add(playerId);
    players.push({
      playerId,
      name,
      charter: text(cells[3]),
      division: text(cells[4]),
      entryPct: text(cells[5]),
      classLabel: text(cells[6]),
    });
  }

  return players;
}

/**
 * One player's draw: `Game`, `Opponent`, `WL`, `Rngr%`, `Court`. Rows that
 * carry no court are dropped — they cannot place anyone on a board.
 */
export function parsePlayerDraw(html: string): PlayerDrawGame[] {
  const games: PlayerDrawGame[] = [];

  for (const cells of tableRows(html)) {
    if (cells.length < 5) continue;
    const game = toInteger(cells[0]);
    const court = toInteger(cells[4]);
    if (game <= 0 || court <= 0) continue;

    const rgrRaw = text(cells[3]);
    const rgrPct = rgrRaw ? Number.parseFloat(rgrRaw) : Number.NaN;

    games.push({
      game,
      opponent: text(cells[1]),
      court,
      result: text(cells[2]),
      rgrPct: Number.isFinite(rgrPct) ? rgrPct : null,
    });
  }

  return games;
}

/**
 * Fold every player's draw into one class-wide, court-by-court schedule.
 *
 * Each `(game, court)` bucket collects the names of the entrants assigned to
 * it. Reading the opponents back out of the draw is tempting, but the roster
 * already lists both sides of every match, so this stays free of name matching
 * and of the duplicate-names traps that come with it.
 */
export function buildBoard(args: {
  eventId: number;
  eventClassId: number;
  classLabel: string;
  players: ClassPlayer[];
  draws: Map<number, PlayerDrawGame[]>;
}): CourtBoard {
  type Bucket = { court: number; players: string[]; rgrPct: number | null };
  const byGame = new Map<number, Map<number, Bucket>>();

  for (const player of args.players) {
    for (const entry of args.draws.get(player.playerId) ?? []) {
      if (entry.court <= 0) continue;

      let courts = byGame.get(entry.game);
      if (!courts) {
        courts = new Map<number, Bucket>();
        byGame.set(entry.game, courts);
      }

      let bucket = courts.get(entry.court);
      if (!bucket) {
        bucket = { court: entry.court, players: [], rgrPct: null };
        courts.set(entry.court, bucket);
      }

      if (!bucket.players.includes(player.name)) bucket.players.push(player.name);
      if (bucket.rgrPct === null && entry.rgrPct !== null) {
        bucket.rgrPct = entry.rgrPct;
      }
    }
  }

  const games: DrawGame[] = [...byGame.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([game, courts]) => ({
      game,
      matches: [...courts.values()]
        .sort((a, b) => a.court - b.court)
        .map((bucket) => ({ court: bucket.court, players: bucket.players })),
    }));

  const courts = [
    ...new Set(games.flatMap((game) => game.matches.map((match) => match.court))),
  ].sort((a, b) => a - b);

  // eShoe only prints a ringer score for the game being played, which is how
  // the board knows where the class is without watching the live feed.
  let inProgressGame: number | null = null;
  for (const [game, buckets] of byGame) {
    if ([...buckets.values()].some((bucket) => bucket.rgrPct !== null)) {
      inProgressGame = Math.max(inProgressGame ?? 0, game);
    }
  }

  return {
    eventId: args.eventId,
    eventClassId: args.eventClassId,
    classLabel: args.classLabel,
    courts,
    games,
    totalGames: games.length > 0 ? games[games.length - 1].game : 0,
    inProgressGame,
    players: args.players,
  };
}
