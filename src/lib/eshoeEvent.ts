/**
 * Read a tournament back from eShoe.
 *
 * eShoe has no route that returns a tournament as JSON. Three public reads
 * together carry it: the event page prints the name, sanction number, begin
 * date and director, `EventClasses` lists every class with its shoe limit, and
 * the posted draw holds the entrants and their games — each game names both
 * players, their entering averages and the score eShoe has for it.
 *
 * The posting token does not help here. eShoe uses it to accept results
 * (`TestConnection` checks it, `eventresults` needs it); no route hands out the
 * entry list, so players and games have to come out of the draw.
 *
 * One thing eShoe does not print is the city and state.
 */
import {
  MAX_POINTS,
  emptyClass,
  newId,
  type Entrant,
  type Game,
  type GameLine,
  type TeamPlayer,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";
import type { EshoeClassDetail, EshoeEventPlayer } from "@/lib/eshoeClasses";

/**
 * The desk's tie-break rules, by eShoe's eight fixed orders.
 *
 * eShoe has one order the desk cannot express in a single rule, so the closest
 * one is chosen. Used when a class is read back from eShoe.
 */
const RANK_BY_TIE_BREAK: Record<number, string> = {
  1: "ringer-h2h",
  2: "ringer-h2h",
  3: "h2h-ringer",
  4: "h2h-overavg",
  5: "overavg-h2h",
  6: "overavg-ringer",
  7: "points-h2h",
  8: "overavg-h2h",
};

/** What a signed-in read adds to a pull: the full class setup and divisions. */
export type PulledSigned = {
  details: EshoeClassDetail[];
  players: EshoeEventPlayer[];
};

const DEFAULT_API = "/eshoe-api";
const DEFAULT_WEB = "/eshoe-web";
const TIMEOUT_MS = 15_000;

const API = (import.meta.env.VITE_ESHOE_API_BASE || DEFAULT_API).replace(
  /\/+$/,
  "",
);
const WEB = (import.meta.env.VITE_ESHOE_WEB_BASE || DEFAULT_WEB).replace(
  /\/+$/,
  "",
);

/** One entrant as the posted draw names them. */
export type PulledPlayer = {
  playerId: number;
  name: string;
  /** Entering ringer percentage eShoe holds for this event. */
  entryPct: number;
};

/** One game of the draw, with its score when eShoe has one. */
export type PulledGame = {
  /** eShoe's game number, which is the desk's round. */
  game: number;
  court: number;
  p1PlayerId: number;
  p2PlayerId: number;
  p1Points: number | null;
  p1Ringers: number | null;
  p2Points: number | null;
  p2Ringers: number | null;
  /** Shoes pitched, or null when neither side has pitched one yet. */
  shoes: number | null;
  approved: boolean;
  /** eShoe's team id on each side: 0 in singles, a real id in doubles. */
  p1TeamId: number;
  p2TeamId: number;
  /**
   * Doubles team ringers: the two partners added together, as eShoe prints
   * them on the game. Null when eShoe prints no team figure.
   */
  p1TeamRingers: number | null;
  p2TeamRingers: number | null;
  /** Doubles team shoes, one figure for both teams. */
  teamShoes: number | null;
  /**
   * Doubles: player A's own shoes, as eShoe prints them. Shoes come in pairs,
   * so this figure is always even, and by the end of a game all four players
   * have thrown the same number.
   */
  playerShoes: number | null;
  /** Doubles: each partner's ringers, as eShoe's live table prints them. */
  p1RingerLines: Array<{ name: string; ringers: number }>;
  p2RingerLines: Array<{ name: string; ringers: number }>;
  /** Doubles: the players eShoe puts on each team, from the draw and live table. */
  p1TeamNames: string[];
  p2TeamNames: string[];
};

/** One class as eShoe has it set up. */
export type PulledClass = {
  /** eShoe's own id for the class, when the list gave one. */
  eventClassId?: number;
  /** Short code the class is played under: "A", "B", "30 FT". */
  code: string;
  /** The longer name eShoe keeps beside the code. */
  description: string;
  /** Shoes per game, or null when eShoe sets no limit. */
  shoes: number | null;
  /** 1 when the game ends on shoes, 2 when it ends on points. */
  gameEnd: number;
  /** True when eShoe's games carry team ids: this class is doubles. */
  doubles: boolean;
  /** Everyone the posted draw puts in this class, highest average first. */
  players: PulledPlayer[];
  /** Every game of the draw, played or not, in eShoe's order. */
  games: PulledGame[];
};

/** Everything eShoe holds for one event. */
export type PulledSetup = {
  eventId: string;
  name: string;
  /** eShoe's event number, which is the NHPA sanction number. */
  sanctionId: string;
  /** `YYYY-MM-DD`, or empty when eShoe has no begin date. */
  date: string;
  director: string;
  classes: PulledClass[];
};

type WireClass = {
  eventClassId?: number;
  classCode?: string | null;
  classDescription?: string | null;
  endAtShoesPoints?: number | null;
  gameEndFormat?: number | null;
};

type WireGame = { gameId?: number; gameGUID?: string };

type WireFrame = { frameId?: number };

type WirePair = {
  game?: number;
  court?: string | null;
  approved?: boolean;
  p1PlayerId?: number;
  p1FullName?: string | null;
  p1EntryAvg?: number | null;
  p1Shoes?: number | null;
  p1Ringers?: number | null;
  p1Points?: number | null;
  p2PlayerId?: number;
  p2FullName?: string | null;
  p2EntryAvg?: number | null;
  p2Shoes?: number | null;
  p2Ringers?: number | null;
  p2Points?: number | null;
  /** eShoe's team id on each side: 0 in singles, a real id in doubles. */
  p1TeamId?: number | null;
  p2TeamId?: number | null;
  /** The line `Ringers: 16/27 Shoes: 20/40 Ringers: 16/19` a doubles game prints. */
  infoText?: string | null;
  frames?: WireFrame[] | null;
};

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'");
}

/** Strip tags, decode entities and collapse the whitespace the page indents. */
function text(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One row of the event page's table, which is written as
 * `<th scope="row">Label</th><td>value</td>`. The label's words can be split
 * across lines, so whitespace between them is allowed.
 */
function field(html: string, label: string): string {
  const words = label.split(/\s+/).map(escapePattern).join("\\s+");
  const pattern = new RegExp(
    `<th[^>]*>\\s*${words}\\s*<\\/th>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`,
    "i",
  );
  const found = pattern.exec(html);
  return found ? text(found[1]) : "";
}

/** `11/17/2026` on the page, `2026-11-17` in the book. */
function isoDate(value: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (us) {
    const [, month, day, year] = us;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

/** The parts of a setup that the event page prints. */
export function parseEventPage(html: string): Omit<
  PulledSetup,
  "eventId" | "classes"
> {
  const name =
    /<h4>\s*Event:\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] ?? "";
  return {
    name: text(name),
    sanctionId: field(html, "Event Number"),
    date: isoDate(field(html, "Begin Date")),
    director: field(html, "Director"),
  };
}

/** A short, plain message for a failed read. */
function readError(status: number, eventId: string): string {
  if (status === 404 || status === 500) {
    return `eShoe does not have an event ${eventId}.`;
  }
  return `eShoe answered ${status} for event ${eventId}.`;
}

async function read(
  url: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; body: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "text/html,application/json" },
    });
    return {
      ok: response.ok,
      status: response.status,
      body: await response.text(),
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      if (signal?.aborted) throw error;
      throw new Error(`eShoe did not answer within ${TIMEOUT_MS / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

function parseJson<T>(body: string): T | null {
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

/** Run at most `limit` calls at a time, keeping the results in order. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  call: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await call(items[index], index);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

/** How many games are read at once. eShoe's edge drops requests that pile up. */
const GAME_CALLS = 6;

/** Whether a game has anything on it yet, so its score should come across. */
function hasResult(pair: WirePair): boolean {
  if (pair.approved) return true;
  if ((pair.frames ?? []).length > 0) return true;
  return [pair.p1Points, pair.p2Points, pair.p1Ringers, pair.p2Ringers].some(
    (value) => typeof value === "number" && value > 0,
  );
}

function toGame(pair: WirePair, p1: number, p2: number): PulledGame {
  const played = hasResult(pair);
  const shoes = Math.max(
    typeof pair.p1Shoes === "number" ? pair.p1Shoes : 0,
    typeof pair.p2Shoes === "number" ? pair.p2Shoes : 0,
  );
  const p1TeamId =
    typeof pair.p1TeamId === "number" && pair.p1TeamId > 0 ? pair.p1TeamId : 0;
  const p2TeamId =
    typeof pair.p2TeamId === "number" && pair.p2TeamId > 0 ? pair.p2TeamId : 0;
  const doubles = p1TeamId > 0 || p2TeamId > 0;
  const team = teamTotals(pair);
  // Player A's own shoes: the first player of the first team. The team figure
  // on eShoe's info line is twice this, and dividing an odd team figure is what
  // put odd shoe counts on the sheet.
  const ownShoes =
    typeof pair.p1Shoes === "number" && pair.p1Shoes > 0
      ? pair.p1Shoes
      : shoes > 0
        ? shoes
        : null;

  return {
    game: typeof pair.game === "number" ? pair.game : 0,
    court: Number.parseInt(String(pair.court ?? ""), 10) || 0,
    p1PlayerId: p1,
    p2PlayerId: p2,
    p1Points: played && typeof pair.p1Points === "number" ? pair.p1Points : null,
    p1Ringers:
      played && typeof pair.p1Ringers === "number" ? pair.p1Ringers : null,
    p2Points: played && typeof pair.p2Points === "number" ? pair.p2Points : null,
    p2Ringers:
      played && typeof pair.p2Ringers === "number" ? pair.p2Ringers : null,
    shoes: shoes > 0 ? shoes : null,
    approved: Boolean(pair.approved),
    p1TeamId,
    p2TeamId,
    p1TeamRingers: doubles && played ? team.p1 : null,
    p2TeamRingers: doubles && played ? team.p2 : null,
    teamShoes: doubles && played ? team.shoes : null,
    playerShoes: doubles ? ownShoes : null,
    p1RingerLines: [],
    p2RingerLines: [],
    p1TeamNames: (pair.p1FullName ?? "").trim()
      ? [(pair.p1FullName ?? "").trim()]
      : [],
    p2TeamNames: (pair.p2FullName ?? "").trim()
      ? [(pair.p2FullName ?? "").trim()]
      : [],
  };
}

/** One player's row on eShoe's live table: a game's shoes, ringers and score. */
type LiveRow = { game: number; court: number; player: string; ringers: number };

/**
 * The live table, which is the one page that splits a team's ringers between
 * the two partners. The game API carries one figure for the team.
 */
function parseLiveRows(html: string): LiveRow[] {
  const rows: LiveRow[] = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<span[^>]*>&nbsp;([^<]*)<\/span>/gi)].map(
      (cell) => text(cell[1]),
    );
    if (cells.length < 7) continue;
    const game = Number(cells[1]);
    const court = Number(cells[2]);
    const player = cells[3];
    const ringers = Number(cells[5]);
    if (!player || !Number.isFinite(game)) continue;
    rows.push({
      game,
      court: Number.isFinite(court) ? court : 0,
      player,
      ringers: Number.isFinite(ringers) ? ringers : 0,
    });
  }
  return rows;
}

function sameName(a: string, b: string): boolean {
  const clean = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  return clean(a) !== "" && clean(a) === clean(b);
}

/** Every player row eShoe prints for one class, or none when the page fails. */
async function liveRows(
  eventId: number,
  eventClassId: number,
): Promise<LiveRow[]> {
  try {
    const answer = await read(
      `${WEB}/Home/FeaturedEvents/GamesInProgressPartial?EventId=${eventId}&PlayerId=0&EventClassId=${eventClassId}`,
    );
    return answer.ok ? parseLiveRows(answer.body) : [];
  } catch {
    return [];
  }
}

/** eShoe's doubles line: `Ringers: 16/27 Shoes: 20/40 Ringers: 16/19`. */
const TEAM_STATS =
  /Ringers:\s*(\d+)\/(\d+)\s+Shoes:\s*(\d+)\/(\d+)\s+Ringers:\s*(\d+)\/(\d+)/i;

/**
 * The two partners' ringers and shoes added together, as eShoe prints them.
 * eShoe gives one player's own ringers on a game and the team total beside it.
 */
function teamTotals(pair: WirePair): {
  p1: number | null;
  p2: number | null;
  shoes: number | null;
} {
  const found = TEAM_STATS.exec(pair.infoText ?? "");
  if (!found) return { p1: null, p2: null, shoes: null };
  const shoes = Number(found[4]);
  return {
    p1: Number(found[2]),
    p2: Number(found[6]),
    shoes: shoes > 0 ? shoes : null,
  };
}

/**
 * One doubles game as the desk keeps it, from eShoe's team row.
 *
 * eShoe puts the team's score on the row and the team's ringers and shoes
 * (both partners added) on its info line. The score is not added up again:
 * eShoe prints the same team score on each partner's line, so adding the two
 * would double it.
 */
/** One partner's ringer line, matched by name to eShoe's live table. */
function ringerLines(
  entrant: Entrant,
  rows: Array<{ name: string; ringers: number }>,
): GameLine[] | undefined {
  const partners = entrant.partners ?? [];
  if (partners.length === 0 || rows.length === 0) return undefined;
  const lines = partners.map((partner) => {
    const found = rows.find((row) => sameName(row.name, partner.name));
    return found ? { playerId: partner.playerId, ringers: found.ringers } : null;
  });
  // Half a side is no split at all, so the team figure is left to speak.
  if (lines.some((line) => line === null)) return undefined;
  return lines as GameLine[];
}

/** The ringers a partner line list adds up to, or null when it is not filled in. */
function linesTotal(lines: GameLine[] | undefined): number | null {
  if (!lines || lines.length === 0) return null;
  if (lines.some((line) => line.ringers === null)) return null;
  return lines.reduce((sum, line) => sum + (line.ringers ?? 0), 0);
}

/** The players on one team: the live table's rows, with the game API's name kept. */
function teamNames(rows: LiveRow[], captain: string): string[] {
  const names = rows.map((row) => row.player.trim()).filter(Boolean);
  const top = captain.trim();
  if (top && !names.some((name) => sameName(name, top))) names.unshift(top);
  return names;
}

/** True when two partner line lists carry the same players and ringers. */
function sameLines(a: GameLine[] | undefined, b: GameLine[]): boolean {
  if (!a || a.length !== b.length) return false;
  return a.every(
    (line, index) =>
      line.playerId === b[index].playerId && line.ringers === b[index].ringers,
  );
}

function doublesGame(game: PulledGame, p1: Entrant, p2: Entrant): Game {
  const played = game.p1Points !== null && game.p2Points !== null;
  const p1Lines = played ? ringerLines(p1, game.p1RingerLines) : undefined;
  const p2Lines = played ? ringerLines(p2, game.p2RingerLines) : undefined;
  // The live table's partners add up to the team's ringers. Its sum is the
  // team figure when eShoe's info line does not print one.
  const p1Team = game.p1TeamRingers ?? linesTotal(p1Lines) ?? game.p1Ringers;
  const p2Team = game.p2TeamRingers ?? linesTotal(p2Lines) ?? game.p2Ringers;
  return {
    id: newId(),
    round: game.game,
    court: game.court,
    p1Id: p1.id,
    p2Id: p2.id,
    p1Points: played ? game.p1Points : null,
    p1Ringers: played ? p1Team : null,
    p2Points: played ? game.p2Points : null,
    p2Ringers: played ? p2Team : null,
    p1Lines,
    p2Lines,
    // The game keeps the team's shoes: player A's own count doubled, so the
    // scores sheet shows player A's even figure and both partners share it.
    shoes:
      game.playerShoes !== null
        ? game.playerShoes * 2
        : (game.teamShoes ?? game.shoes),
    approved: game.approved,
  };
}

/** eShoe's team id for each player id, learned from a doubles draw. */
function teamIdsByPlayer(games: PulledGame[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const game of games) {
    if (game.p1TeamId > 0 && game.p1PlayerId > 0) {
      map.set(game.p1PlayerId, game.p1TeamId);
    }
    if (game.p2TeamId > 0 && game.p2PlayerId > 0) {
      map.set(game.p2PlayerId, game.p2TeamId);
    }
  }
  return map;
}

/** The players eShoe has on each team, learned from every game of the draw. */
function teamRosters(games: PulledGame[]): Map<number, string[]> {
  const map = new Map<number, string[]>();
  const add = (teamId: number, names: string[]) => {
    if (teamId <= 0) return;
    const list = map.get(teamId) ?? [];
    for (const name of names) {
      const clean = name.trim();
      if (clean && !list.some((one) => sameName(one, clean))) list.push(clean);
    }
    if (list.length > 0) map.set(teamId, list);
  };
  for (const game of games) {
    add(game.p1TeamId, game.p1TeamNames);
    add(game.p2TeamId, game.p2TeamNames);
  }
  return map;
}

/**
 * The eShoe team id a desk team plays under, or null when the pairings differ.
 *
 * eShoe's live table names both partners of a team, so both players of the
 * desk team must be on the same eShoe team. A team whose roster eShoe did not
 * name falls back to the one card the game API prints, but two partners on
 * different eShoe teams are never put together.
 */
function eshoeTeamOf(
  partners: TeamPlayer[] | undefined,
  byPlayer: Map<number, number>,
  rosters: Map<number, string[]>,
): number | null {
  if (!partners || partners.length === 0) return null;
  for (const [team, names] of rosters) {
    if (names.length < 2) continue;
    if (
      partners.every((partner) =>
        names.some((name) => sameName(name, partner.name)),
      )
    ) {
      return team;
    }
  }
  const cards = partners
    .map((partner) => byPlayer.get(partner.playerId) ?? null)
    .filter((team): team is number => team !== null);
  if (cards.length === 0) return null;
  const first = cards[0];
  if (cards.some((team) => team !== first)) return null;
  // A roster with both names already failed the check above, so this team is
  // not the desk team's eShoe team.
  if ((rosters.get(first) ?? []).length >= 2) return null;
  return first;
}

/**
 * Everyone and every game the posted draw puts in one class.
 *
 * eShoe has no entries route, so the class is collected from the games: the
 * class lists its courts, each court lists its games, and each game names both
 * players, their entering averages and the score so far. A game that cannot be
 * read is skipped rather than failing the class, and a player seen twice is
 * kept once.
 *
 * This reads games (`GameStart`), which returns a game without changing it. A
 * class with no draw yet comes back empty: eShoe has nowhere to list entries
 * before the games are made.
 */
async function classContent(
  eventId: number,
  classId: number,
  signal?: AbortSignal,
): Promise<{ players: PulledPlayer[]; games: PulledGame[]; doubles: boolean }> {
  const [courtsAnswer, live] = await Promise.all([
    read(`${API}/EventClassCourts/${classId}`, signal),
    liveRows(eventId, classId),
  ]);
  if (!courtsAnswer.ok) return { players: [], games: [], doubles: false };
  const courts = parseJson<number[]>(courtsAnswer.body) ?? [];

  const gameLists = await mapLimit(courts, 3, (court) =>
    read(`${API}/EventCourtGames/${classId}/${court}`, signal),
  );

  const listed = gameLists.flatMap((answer) =>
    answer.ok ? (parseJson<WireGame[]>(answer.body) ?? []) : [],
  );

  // A game can be listed on more than one court while it is being moved.
  const seen = new Set<number>();
  const playable = listed.filter(
    (game): game is { gameId: number; gameGUID: string } => {
      if (typeof game.gameId !== "number" || typeof game.gameGUID !== "string") {
        return false;
      }
      if (seen.has(game.gameId)) return false;
      seen.add(game.gameId);
      return true;
    },
  );

  const answers = await mapLimit(playable, GAME_CALLS, (game) =>
    read(`${API}/GameStart/${game.gameId}/${game.gameGUID}`, signal),
  );

  const byPlayer = new Map<number, PulledPlayer>();
  const games: PulledGame[] = [];

  for (const answer of answers) {
    if (!answer.ok) continue;
    const pair = parseJson<WirePair>(answer.body);
    if (!pair) continue;

    const sides: Array<
      [number | undefined, string | null | undefined, number | null | undefined]
    > = [
      [pair.p1PlayerId, pair.p1FullName, pair.p1EntryAvg],
      [pair.p2PlayerId, pair.p2FullName, pair.p2EntryAvg],
    ];

    for (const [playerId, fullName, entryAvg] of sides) {
      const name = (fullName ?? "").trim();
      if (typeof playerId !== "number" || !name) continue;
      const player: PulledPlayer = {
        playerId,
        name,
        entryPct:
          typeof entryAvg === "number" ? Math.round(entryAvg * 100) / 100 : 0,
      };
      const known = byPlayer.get(playerId);
      if (!known || player.entryPct > known.entryPct) {
        byPlayer.set(playerId, player);
      }
    }

    if (typeof pair.p1PlayerId === "number" && typeof pair.p2PlayerId === "number") {
      const game = toGame(pair, pair.p1PlayerId, pair.p2PlayerId);

      // The live table lists two rows a side in doubles, so a side is split in
      // halves and named by the partner the game API knows.
      const onCourt = live.filter(
        (row) => row.game === game.game && row.court === game.court,
      );
      if (onCourt.length > 1) {
        const half = onCourt.length > 2 ? 2 : 1;
        const first = onCourt.slice(0, half);
        const second = onCourt.slice(half, half * 2);
        const firstIsP1 = first.some((row) =>
          sameName(row.player, pair.p1FullName ?? ""),
        );
        const p1Rows = firstIsP1 ? first : second;
        const p2Rows = firstIsP1 ? second : first;
        game.p1RingerLines = p1Rows.map((row) => ({
          name: row.player,
          ringers: row.ringers,
        }));
        game.p2RingerLines = p2Rows.map((row) => ({
          name: row.player,
          ringers: row.ringers,
        }));
        game.p1TeamNames = teamNames(p1Rows, pair.p1FullName ?? "");
        game.p2TeamNames = teamNames(p2Rows, pair.p2FullName ?? "");
      }

      games.push(game);
    }
  }

  return {
    players: [...byPlayer.values()].sort(
      (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
    ),
    games: games.sort((a, b) => a.game - b.game || a.court - b.court),
    doubles: games.some((game) => game.p1TeamId > 0 || game.p2TeamId > 0),
  };
}

/**
 * Read one event from eShoe: its setup, its classes, its players and its games.
 *
 * Every read is public and changes nothing. The classes are read even when the
 * page fails, so an event that is set up but has no page yet is not lost; only
 * an event eShoe has never heard of throws.
 */
export async function pullSetup(
  eventId: string,
  signal?: AbortSignal,
): Promise<PulledSetup> {
  const id = eventId.trim();
  if (!/^\d{3,}$/.test(id)) {
    throw new Error("An eShoe event id is a number, for example 4826006.");
  }

  const [page, classes] = await Promise.all([
    read(`${WEB}/Home/EventSearch/Event/${id}`, signal),
    read(`${API}/EventClasses/${id}`, signal),
  ]);

  if (!page.ok && !classes.ok) throw new Error(readError(page.status, id));
  if (!page.ok && classes.body.trim() === "[]") {
    throw new Error(readError(page.status, id));
  }

  const details = page.ok
    ? parseEventPage(page.body)
    : { name: "", sanctionId: "", date: "", director: "" };

  let wire: WireClass[] = [];
  try {
    const parsed = JSON.parse(classes.body) as unknown;
    if (Array.isArray(parsed)) wire = parsed as WireClass[];
  } catch {
    // A body that is not JSON means eShoe has nothing to list.
  }

  const pulledClasses: PulledClass[] = await mapLimit(
    wire,
    3,
    async (entry, index) => {
      const code = (entry.classCode ?? "").trim() || `Class ${index + 1}`;
      const shoes =
        typeof entry.endAtShoesPoints === "number" && entry.endAtShoesPoints > 0
          ? entry.endAtShoesPoints
          : null;
      const content =
        typeof entry.eventClassId === "number"
          ? await classContent(Number(id), entry.eventClassId, signal).catch(() => ({
              players: [],
              games: [],
              doubles: false,
            }))
          : { players: [], games: [], doubles: false };
      return {
        eventClassId:
          typeof entry.eventClassId === "number" ? entry.eventClassId : undefined,
        code,
        description: (entry.classDescription ?? "").trim() || code,
        shoes,
        gameEnd: entry.gameEndFormat === 2 ? 2 : 1,
        ...content,
      };
    },
  );

  if (!details.name && pulledClasses.length === 0) {
    throw new Error(`eShoe has nothing set up for event ${id}.`);
  }

  return { eventId: id, ...details, classes: pulledClasses };
}

/**
 * Build eShoe's copy of the tournament.
 *
 * eShoe is the record of what has happened, so the classes, the players and
 * every game come across as eShoe has them, with the scores it has already
 * accepted. The waiting list is emptied because a pulled event has no such
 * list — everyone is in a class.
 *
 * Two things stay as this book has them, so a refresh cannot drop work that has
 * not reached eShoe yet:
 *
 * - A class eShoe does not have. The director may have added it here and not
 *   sent it, or eShoe may spell its code another way.
 * - A class eShoe has with no games on it. The public draw cannot list entries
 *   before the games exist, so the class looks empty there. Signed in, eShoe's
 *   players page does name the class of every player, so the roster comes from
 *   there and the book keeps its draw.
 *
 * Fields eShoe left blank keep what the book already had.
 */
/** What a score-only refresh changed. */
export type ScoreMerge = {
  /** Classes found in both places. */
  classes: number;
  /** Games whose score, shoes or final mark changed. */
  updated: number;
  /** Games eShoe has that the book did not, added with their score. */
  added: number;
  /** Scored games skipped because a player or team in them is not in the book. */
  skipped: number;
  /** True when anything changed, including a class that turned doubles. */
  changed: boolean;
};

/**
 * Bring only the scores over from eShoe.
 *
 * Once the tournament is under way the roster is fixed: the players, their
 * divisions, their paid marks and the class settings all stay as the director
 * has them here. A game still counts only when eShoe has both players' points,
 * so a local score that has not been sent is never blanked, and a game that is
 * not in the book yet is added with the score eShoe has for it.
 */
export function mergePulledScores(
  tournament: Tournament,
  pulled: PulledSetup,
): { tournament: Tournament; merged: ScoreMerge } {
  const merged: ScoreMerge = {
    classes: 0,
    updated: 0,
    added: 0,
    skipped: 0,
    changed: false,
  };

  const classes: TournamentClass[] = tournament.classes.map((klass) => {
    const source = pulled.classes.find(
      (entry) => entry.code.trim().toUpperCase() === klass.name.trim().toUpperCase(),
    );
    if (!source) return klass;
    merged.classes += 1;

    // Doubles: the games are team games, matched by eShoe's team id through
    // either partner's card.
    if (source.doubles) {
      const doubled: TournamentClass = { ...klass, format: "doubles" };
      if (klass.format !== "doubles") merged.changed = true;
      const byPlayer = teamIdsByPlayer(source.games);
      const rosters = teamRosters(source.games);
      const teamToEntrant = new Map<number, Entrant>();
      for (const entrant of klass.entrants) {
        const team = eshoeTeamOf(entrant.partners, byPlayer, rosters);
        if (team !== null) teamToEntrant.set(team, entrant);
      }

      const pairKey = (a: string, b: string) => [a, b].sort().join("|");
      const byPair = new Map<string, number[]>();
      klass.games.forEach((game, index) => {
        const key = pairKey(game.p1Id, game.p2Id);
        const at = byPair.get(key) ?? [];
        at.push(index);
        byPair.set(key, at);
      });

      const games = [...klass.games];
      for (const game of source.games) {
        const first = teamToEntrant.get(game.p1TeamId);
        const second = teamToEntrant.get(game.p2TeamId);
        if (!first || !second || first.id === second.id) {
          // Only a game with a result is worth a warning: an unplayed game that
          // cannot be placed has no score to lose.
          if (game.p1Points !== null && game.p2Points !== null) {
            merged.skipped += 1;
          }
          continue;
        }
        const index = byPair.get(pairKey(first.id, second.id))?.shift();
        const brought = doublesGame(game, first, second);
        if (index === undefined) {
          games.push(brought);
          merged.added += 1;
          merged.changed = true;
          continue;
        }

        const current = games[index];
        const next = { ...current };
        let changed = false;

        if (current.p1Id !== first.id) {
          next.p1Id = first.id;
          next.p2Id = second.id;
          next.p1Points = current.p2Points;
          next.p1Ringers = current.p2Ringers;
          next.p1Lines = current.p2Lines;
          next.p2Points = current.p1Points;
          next.p2Ringers = current.p1Ringers;
          next.p2Lines = current.p1Lines;
          changed = true;
        }

        // eShoe is the record for the score, so its points and ringers replace
        // the ones here even when this game was pulled before. Its live table
        // splits each team's ringers per partner: when it gives a split, the
        // split replaces the lines here; when it does not, the lines here stay
        // only if they add up to eShoe's team ringers.
        if (game.p1Points !== null && game.p2Points !== null) {
          if (
            next.p1Points !== brought.p1Points ||
            next.p2Points !== brought.p2Points ||
            next.p1Ringers !== brought.p1Ringers ||
            next.p2Ringers !== brought.p2Ringers
          ) {
            next.p1Points = brought.p1Points;
            next.p1Ringers = brought.p1Ringers;
            next.p2Points = brought.p2Points;
            next.p2Ringers = brought.p2Ringers;
            changed = true;
          }
          if (brought.p1Lines) {
            if (!sameLines(next.p1Lines, brought.p1Lines)) {
              next.p1Lines = brought.p1Lines;
              changed = true;
            }
          } else if (
            brought.p1Ringers !== null &&
            next.p1Lines !== undefined &&
            linesTotal(next.p1Lines) !== brought.p1Ringers
          ) {
            next.p1Lines = undefined;
            changed = true;
          }
          if (brought.p2Lines) {
            if (!sameLines(next.p2Lines, brought.p2Lines)) {
              next.p2Lines = brought.p2Lines;
              changed = true;
            }
          } else if (
            brought.p2Ringers !== null &&
            next.p2Lines !== undefined &&
            linesTotal(next.p2Lines) !== brought.p2Ringers
          ) {
            next.p2Lines = undefined;
            changed = true;
          }
        }

        if (brought.shoes !== null && next.shoes !== brought.shoes) {
          next.shoes = brought.shoes;
          changed = true;
        }
        if (brought.approved && !next.approved) {
          next.approved = true;
          changed = true;
        }
        if (game.game > 0 && next.round !== game.game) {
          next.round = game.game;
          changed = true;
        }
        if (game.court > 0 && next.court !== game.court) {
          next.court = game.court;
          changed = true;
        }

        if (changed) {
          games[index] = next;
          merged.updated += 1;
          merged.changed = true;
        }
      }

      return { ...doubled, games };
    }

    const entrantByPlayer = new Map<number, string>();
    for (const entrant of klass.entrants) {
      if (typeof entrant.playerId === "number") {
        entrantByPlayer.set(entrant.playerId, entrant.id);
      }
    }

    // A double round robin meets every pair twice, so one pair can point at
    // more than one game. Keeping only the last of them put eShoe's first
    // meeting on the book's second one, which is why a game started in eShoe as
    // game 1 showed up here as game 4. eShoe numbers its games in playing
    // order, so each of its meetings takes the next game this book has for the
    // same pair: first meeting with the first, the repeat with the repeat.
    const pairKey = (a: string, b: string) => [a, b].sort().join("|");
    const byPair = new Map<string, number[]>();
    klass.games.forEach((game, index) => {
      const key = pairKey(game.p1Id, game.p2Id);
      const at = byPair.get(key) ?? [];
      at.push(index);
      byPair.set(key, at);
    });

    const games = [...klass.games];

    for (const game of source.games) {
      const first = entrantByPlayer.get(game.p1PlayerId);
      const second = entrantByPlayer.get(game.p2PlayerId);
      if (!first || !second) {
        if (game.p1Points !== null && game.p2Points !== null) {
          merged.skipped += 1;
        }
        continue;
      }

      const index = byPair.get(pairKey(first, second))?.shift();
      if (index === undefined) {
        games.push({
          id: newId(),
          round: game.game,
          court: game.court,
          p1Id: first,
          p2Id: second,
          p1Points: game.p1Points,
          p1Ringers: game.p1Ringers,
          p2Points: game.p2Points,
          p2Ringers: game.p2Ringers,
          shoes: game.shoes,
          approved: game.approved,
        });
        merged.added += 1;
        merged.changed = true;
        continue;
      }

      const current = games[index];
      const next = { ...current };
      let changed = false;

      // eShoe lists the better seed first. When this book has the pair the
      // other way round, the row turns to eShoe's order and its own score moves
      // with its player, so the desk reads like eShoe's own sheet.
      if (current.p1Id !== first) {
        next.p1Id = first;
        next.p2Id = second;
        next.p1Points = current.p2Points;
        next.p1Ringers = current.p2Ringers;
        next.p2Points = current.p1Points;
        next.p2Ringers = current.p1Ringers;
        changed = true;
      }

      // Both points from eShoe mean the game is over there; one side only is a
      // machine mid-game, which the director can leave running.
      if (game.p1Points !== null && game.p2Points !== null) {
        const p1Points = game.p1Points;
        const p2Points = game.p2Points;
        const p1Ringers = game.p1Ringers;
        const p2Ringers = game.p2Ringers;
        if (
          next.p1Points !== p1Points ||
          next.p2Points !== p2Points ||
          next.p1Ringers !== p1Ringers ||
          next.p2Ringers !== p2Ringers
        ) {
          next.p1Points = p1Points;
          next.p1Ringers = p1Ringers;
          next.p2Points = p2Points;
          next.p2Ringers = p2Ringers;
          changed = true;
        }
      }

      if (game.shoes !== null && next.shoes !== game.shoes) {
        next.shoes = game.shoes;
        changed = true;
      }

      if (game.approved && !next.approved) {
        next.approved = true;
        changed = true;
      }

      // eShoe names the game and the court, so its figure wins here: the
      // director then reads the same game and court number on both screens.
      if (game.game > 0 && next.round !== game.game) {
        next.round = game.game;
        changed = true;
      }
      if (game.court > 0 && next.court !== game.court) {
        next.court = game.court;
        changed = true;
      }

      if (changed) {
        games[index] = next;
        merged.updated += 1;
      }
    }

    return { ...klass, games };
  });

  return { tournament: { ...tournament, classes }, merged };
}

/**
 * Everyone eShoe has entered on the event.
 *
 * The draw names the players of a class that has games. A class with no draw
 * yet names nobody there, and its players are counted from the players page
 * instead, so the figure is not short by a class.
 */
export function countPulledPlayers(
  pulled: PulledSetup,
  signed?: PulledSigned,
): number {
  const inClass = new Map<string, number>();
  for (const player of signed?.players ?? []) {
    const code = player.className.trim().toUpperCase();
    if (code === "") continue;
    inClass.set(code, (inClass.get(code) ?? 0) + 1);
  }

  return pulled.classes.reduce((sum, entry) => {
    if (entry.players.length > 0) return sum + entry.players.length;
    const codes = [entry.code, entry.description].map((code) =>
      code.trim().toUpperCase(),
    );
    return sum + codes.reduce((most, code) => Math.max(most, inClass.get(code) ?? 0), 0);
  }, 0);
}

export function withPulledSetup(
  tournament: Tournament,
  pulled: PulledSetup,
  signed?: PulledSigned,
): Tournament {
  const divisionOf = new Map<number, string>();
  for (const player of signed?.players ?? []) {
    const card = Number(player.card);
    if (Number.isFinite(card) && player.division) {
      divisionOf.set(card, player.division);
    }
  }

  /**
   * Everyone eShoe puts in this class, from its own players page.
   *
   * A class with no draw yet has no other list on eShoe, so this is the only
   * way to see who is entered. The page names the class of each player, either
   * by the code or by the longer name, so both are matched.
   */
  const enteredIn = (codes: string[]): PulledPlayer[] => {
    const wanted = new Set(
      codes.map((code) => code.trim().toUpperCase()).filter(Boolean),
    );
    return (signed?.players ?? [])
      .filter((player) => wanted.has(player.className.trim().toUpperCase()))
      .map((player) => ({
        playerId: Number(player.card),
        name: player.name.trim(),
        entryPct:
          typeof player.entryPct === "number"
            ? Math.round(player.entryPct * 100) / 100
            : 0,
      }))
      .filter((player) => Number.isFinite(player.playerId) && player.name !== "")
      .sort((a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name));
  };

  const pulledClasses: TournamentClass[] = pulled.classes.map((entry) => {
    const upper = entry.code.trim().toUpperCase();
    const held = tournament.classes.find(
      (klass) => klass.name.trim().toUpperCase() === upper,
    );

    // A class with no draw prints no players on eShoe's public side, so the
    // roster has to come from the players page. Without it, this book's own
    // copy is the only list there is.
    const noDraw = entry.players.length === 0;
    const roster = noDraw ? enteredIn([entry.code, entry.description]) : [];
    if (held && noDraw && roster.length === 0 && entry.games.length === 0) {
      return held;
    }
    const detail =
      signed?.details.find((one) => one.eventClassId === entry.eventClassId) ??
      signed?.details.find((one) => one.code.trim().toUpperCase() === upper);

    // The class form has everything; the public list is the fallback.
    const gameEnd = detail ? detail.gameEnd : entry.gameEnd;
    const endAt = detail ? detail.endAt : entry.shoes;
    const klass: TournamentClass = {
      ...emptyClass(entry.code),
      className:
        detail?.name && detail.name !== detail.code
          ? detail.name
          : entry.description && entry.description !== entry.code
            ? entry.description
            : undefined,
      timeOfPlay: detail?.timeOfPlay
        ? detail.timeOfPlay.slice(11, 16)
        : undefined,
      playDate: detail?.timeOfPlay ? detail.timeOfPlay.slice(0, 10) : undefined,
      pairing: detail?.pairing,
      courts: detail?.courts || undefined,
      division: detail?.division,
      rankMethod: detail
        ? (RANK_BY_TIE_BREAK[detail.tieBreaker] ?? emptyClass(entry.code).rankMethod)
        : emptyClass(entry.code).rankMethod,
      handicapPct: detail?.handicapPct ?? 0,
      // A class that ends on points has no shoe limit, and its figure is the
      // points a game ends at.
      shoes: gameEnd === 2 ? null : endAt,
      endAtPoints: gameEnd === 2 ? (endAt ?? MAX_POINTS) : undefined,
    };

    // Doubles: eShoe's row is a team, and the teams are made in the desk (a
    // team name and two players, as on HSMaster's Teams page). A refresh marks
    // the class doubles and brings the team scores onto the teams already
    // here, matching eShoe's team id through either partner's card.
    if (entry.doubles) {
      const doubled: TournamentClass = { ...klass, format: "doubles" };
      if (!held) return doubled;
      const byPlayer = teamIdsByPlayer(entry.games);
      const rosters = teamRosters(entry.games);
      // A doubles team keeps each partner's eShoe division, so the lineup can
      // print it beside the team. Older books have no partner division, so the
      // refresh fills it in from the players page.
      const entrants = held.entrants.map((entrant) => {
        if (!entrant.partners?.length) return entrant;
        const partners = entrant.partners.map((partner) => ({
          ...partner,
          division:
            partner.division?.trim() ||
            divisionOf.get(partner.playerId) ||
            undefined,
        }));
        const partnerDivisions = [
          ...new Set(
            partners
              .map((partner) => partner.division?.trim() ?? "")
              .filter(Boolean),
          ),
        ];
        return {
          ...entrant,
          division:
            entrant.division?.trim() || partnerDivisions.join(" / "),
          partners,
        };
      });
      const teamToEntrant = new Map<number, Entrant>();
      for (const entrant of entrants) {
        const team = eshoeTeamOf(entrant.partners, byPlayer, rosters);
        if (team !== null) teamToEntrant.set(team, entrant);
      }
      const seen = new Set<string>();
      const games = entry.games.flatMap((game) => {
        const p1 = teamToEntrant.get(game.p1TeamId);
        const p2 = teamToEntrant.get(game.p2TeamId);
        if (!p1 || !p2 || p1.id === p2.id) return [];
        const key = `${game.game}-${p1.id}-${p2.id}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [doublesGame(game, p1, p2)];
      });
      return { ...doubled, entrants, games };
    }

    const listed = entry.players.length > 0 ? entry.players : roster;
    const entrants = listed.map((player, index) => ({
      id: newId(),
      playerId: player.playerId,
      name: player.name,
      division: divisionOf.get(player.playerId) ?? "",
      entryPct: player.entryPct,
      seed: index + 1,
      paid: false,
    }));

    // With no draw read back, the games come from this book, and a game names
    // its two players by the ids the book gave them. Those ids are kept, so a
    // new entrant joins the draw instead of breaking it.
    if (noDraw && held) {
      const byCard = new Map(
        held.entrants.map((entrant) => [entrant.playerId, entrant]),
      );
      const placedRows = listed.filter((player) => !byCard.has(player.playerId));
      const joined = placedRows.map((player, index) => ({
        id: newId(),
        playerId: player.playerId,
        name: player.name,
        division: divisionOf.get(player.playerId) ?? "",
        entryPct: player.entryPct,
        seed: byCard.size + index + 1,
        paid: false,
      }));
      const all = [...held.entrants, ...joined]
        .map((entrant) => ({
          ...entrant,
          // The players page is newer than the book, so its average wins.
          entryPct:
            listed.find((player) => player.playerId === entrant.playerId)
              ?.entryPct ?? entrant.entryPct,
        }))
        .sort(
          (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
        )
        .map((entrant, index) => ({ ...entrant, seed: index + 1 }));

      return { ...klass, entrants: all, games: held.games };
    }

    const byPlayer = new Map(
      entrants.map((entrant) => [entrant.playerId, entrant.id]),
    );
    const seen = new Set<string>();

    const games = entry.games.flatMap((game) => {
      const p1Id = byPlayer.get(game.p1PlayerId);
      const p2Id = byPlayer.get(game.p2PlayerId);
      if (!p1Id || !p2Id) return [];

      const key = `${game.game}-${p1Id}-${p2Id}`;
      if (seen.has(key)) return [];
      seen.add(key);

      return [
        {
          id: newId(),
          round: game.game,
          court: game.court,
          p1Id,
          p2Id,
          p1Points: game.p1Points,
          p1Ringers: game.p1Ringers,
          p2Points: game.p2Points,
          p2Ringers: game.p2Ringers,
          shoes: game.shoes,
          approved: game.approved,
        },
      ];
    });

    return { ...klass, entrants, games };
  });

  // A class this book has and eShoe does not stays, after eShoe's own order.
  const fromEshoe = new Set(
    pulledClasses.map((klass) => klass.name.trim().toUpperCase()),
  );
  const kept = tournament.classes.filter(
    (klass) => !fromEshoe.has(klass.name.trim().toUpperCase()),
  );

  return {
    ...tournament,
    name: pulled.name || tournament.name,
    sanctionId: pulled.sanctionId || tournament.sanctionId,
    date: pulled.date || tournament.date,
    director: pulled.director || tournament.director,
    eshoeEventId: pulled.eventId,
    entries: [],
    classes:
      pulledClasses.length > 0
        ? [...pulledClasses, ...kept]
        : tournament.classes,
  };
}
