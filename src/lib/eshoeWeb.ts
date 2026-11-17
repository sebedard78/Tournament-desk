import type { GamePair } from "@/lib/gamepair";

/**
 * Read-only scores from eShoe's public "games in progress" page.
 *
 * The JSON API has no query that returns scores — `GameStart` is the only one,
 * and it is named as an action. This page is what the public website itself
 * prints, so polling it cannot change anything on a court: it is a GET against
 * a server-rendered table with no state on the other end.
 *
 * It goes through `/eshoe-web` (see `vite.config.ts`) for the same reason as
 * the JSON API: eShoe sends no CORS headers, so a browser cannot read it
 * directly.
 */
const DEFAULT_BASE = "/eshoe-web";
const TIMEOUT_MS = 15_000;

const BASE = (import.meta.env.VITE_ESHOE_WEB_BASE || DEFAULT_BASE).replace(
  /\/+$/,
  "",
);

/** One pitcher on one court, as the public page prints them. */
export type LiveRow = {
  classLabel: string;
  game: number;
  court: number;
  player: string;
  shoes: number;
  ringers: number;
  score: number;
};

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
  return decodeEntities(html.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function toCount(html: string): number {
  const digits = text(html).replace(/[^0-9-]/g, "");
  if (!digits || digits === "-") return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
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

/**
 * The table carries class, game and court on every row, but a continuation row
 * can leave them blank, so the last values are carried forward.
 */
export function parseLiveRows(html: string): LiveRow[] {
  const rows: LiveRow[] = [];
  let previous = { classLabel: "", game: 0, court: 0 };

  for (const cells of tableRows(html)) {
    if (cells.length < 7) continue;
    const player = text(cells[3]);
    if (!player) continue;

    const classLabel = text(cells[0]) || previous.classLabel;
    const game = toCount(cells[1]) || previous.game;
    const court = toCount(cells[2]) || previous.court;
    previous = { classLabel, game, court };

    rows.push({
      classLabel,
      game,
      court,
      player,
      shoes: toCount(cells[4]),
      ringers: toCount(cells[5]),
      score: toCount(cells[6]),
    });
  }

  return rows;
}

/** Every pitcher row currently shown for one class of one event. */
export async function fetchLiveRows(
  eventId: number,
  eventClassId: number,
  signal?: AbortSignal,
): Promise<LiveRow[]> {
  const params = new URLSearchParams({
    EventId: String(eventId),
    PlayerId: "0",
    EventClassId: String(eventClassId),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  try {
    const response = await fetch(
      `${BASE}/Home/FeaturedEvents/GamesInProgressPartial?${params}`,
      { signal: controller.signal, headers: { Accept: "text/html" } },
    );
    if (!response.ok) {
      throw new Error(`eShoe's live page answered ${response.status}`);
    }
    return parseLiveRows(await response.text());
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      if (signal?.aborted) throw error;
      throw new Error(`eShoe's live page did not answer within ${TIMEOUT_MS / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

const normalise = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Fold the public numbers onto the games the board attached to.
 *
 * Names decide which side is which, because the page lists rows in whatever
 * order the server sorts them and has no notion of "player one". A row that
 * matches neither name is ignored rather than guessed at — a wrong score on a
 * board is worse than a stale one.
 *
 * Only shoes, ringers and points are taken. Approval, forfeits, the court and
 * the GUID stay exactly as the API reported them, because the public page
 * cannot know them.
 */
/** The rows on the public page that belong to one game, if it is listed. */
export function findRows(
  pair: GamePair,
  rows: LiveRow[],
): { p1: LiveRow | undefined; p2: LiveRow | undefined } {
  const court = Number(pair.Court);
  const onCourt = rows.filter(
    (row) => row.court === court && row.game === pair.Game,
  );
  if (onCourt.length === 0) return { p1: undefined, p2: undefined };

  return {
    p1: onCourt.find((row) => normalise(row.player) === normalise(pair.P1FullName)),
    p2: onCourt.find((row) => normalise(row.player) === normalise(pair.P2FullName)),
  };
}

export function applyLiveRows(pairs: GamePair[], rows: LiveRow[]): GamePair[] {
  return pairs.map((pair) => {
    const { p1, p2 } = findRows(pair, rows);
    if (!p1 && !p2) return pair;

    return {
      ...pair,
      P1Shoes: p1 ? p1.shoes : pair.P1Shoes,
      P1Ringers: p1 ? p1.ringers : pair.P1Ringers,
      P1Points: p1 ? p1.score : pair.P1Points,
      P2Shoes: p2 ? p2.shoes : pair.P2Shoes,
      P2Ringers: p2 ? p2.ringers : pair.P2Ringers,
      P2Points: p2 ? p2.score : pair.P2Points,
    };
  });
}
