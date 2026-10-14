import { v } from "convex/values";
import { action } from "./_generated/server";
import type { ClassPlayer, CourtBoard, PlayerDrawGame } from "../lib/courts";
import { buildBoard, parsePlayerDraw, parseRoster } from "./courtsParse";

/**
 * Read-only proxy for eShoe's court-assignment data.
 *
 * The "Court Assignment" page is a player search that answers with one
 * entrant's whole draw, and the entries page lists a class's roster. Neither
 * sends CORS headers, so the browser cannot read them. This action fetches the
 * entries table, asks for every entrant's draw, then folds them into a single
 * class-wide schedule the board can render.
 */

const SITE = "https://www.nhpa-eshoe.com";
const REQUEST_TIMEOUT_MS = 20_000;

/** A class can list hundreds of entrants; cap the fan-out we are willing to do. */
const MAX_PLAYERS = 64;
/** How many draw requests to have in flight at once. */
const CONCURRENCY = 8;

async function getHtml(
  path: string,
  params: Record<string, string | number>,
): Promise<string> {
  const url = new URL(SITE + path);
  for (const [key, value] of Object.entries(params)) {
    if (value === "" || value === null || value === undefined) continue;
    url.searchParams.set(key, String(value));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
    if (!response.ok) {
      throw new Error(`eShoe responded ${response.status} for ${path}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * eShoe answers the player lookup as a form POST. A plain GET returns an empty
 * shell, so the request has to match the shape the page's own script sends.
 */
async function postForm(
  path: string,
  body: Record<string, string | number>,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(SITE + path, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(
        Object.entries(body).map(([key, value]) => [key, String(value)]),
      ).toString(),
    });
    if (!response.ok) {
      throw new Error(`eShoe responded ${response.status} for ${path}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Every entrant of one class, with the card id the draw lookup needs. */
export const eventRoster = action({
  args: { eventId: v.number(), eventClassId: v.number() },
  handler: async (_ctx, args): Promise<ClassPlayer[]> => {
    const html = await getHtml("/Home/FeaturedEvents/EventPlayers", {
      EventId: args.eventId,
      EventClassId: args.eventClassId,
    });
    return parseRoster(html);
  },
});

/** One entrant's full draw: game, opponent and court for the whole class. */
export const playerDraw = action({
  args: { eventId: v.number(), playerId: v.number() },
  handler: async (_ctx, args): Promise<PlayerDrawGame[]> => {
    const html = await postForm("/Home/FeaturedEvents/GetMyCourts", {
      EventId: args.eventId,
      PlayerId: args.playerId,
    });
    return parsePlayerDraw(html);
  },
});

/**
 * The full court-by-court schedule for a class.
 *
 * The draw is slow-moving — courts are fixed for the day — so the board fetches
 * this on a lazy cycle and keeps the fast score refresh on the live feed.
 */
export const courtBoard = action({
  args: { eventId: v.number(), eventClassId: v.number() },
  handler: async (_ctx, args): Promise<CourtBoard> => {
    const rosterHtml = await getHtml("/Home/FeaturedEvents/EventPlayers", {
      EventId: args.eventId,
      EventClassId: args.eventClassId,
    });

    const players = parseRoster(rosterHtml)
      .filter((player) => player.playerId > 0)
      .slice(0, MAX_PLAYERS);

    const draws = new Map<number, PlayerDrawGame[]>();

    // Batched so a 64-player class opens eight sockets, not sixty-four, and one
    // entrant whose lookup fails never sinks the whole board.
    for (let index = 0; index < players.length; index += CONCURRENCY) {
      const batch = players.slice(index, index + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (player) => {
          try {
            const html = await postForm("/Home/FeaturedEvents/GetMyCourts", {
              EventId: args.eventId,
              PlayerId: player.playerId,
            });
            return [player.playerId, parsePlayerDraw(html)] as const;
          } catch {
            return [player.playerId, [] as PlayerDrawGame[]] as const;
          }
        }),
      );
      for (const [playerId, draw] of results) draws.set(playerId, draw);
    }

    return buildBoard({
      eventId: args.eventId,
      eventClassId: args.eventClassId,
      classLabel: players[0]?.classLabel ?? "",
      players,
      draws,
    });
  },
});
