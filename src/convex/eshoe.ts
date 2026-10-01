import { v } from "convex/values";
import { action } from "./_generated/server";
import type { EventClass, EventInfo, EventPage, EventSummary, GameRow } from "../lib/eshoe";

/**
 * Read-only proxy for the public NHPA eShoe pages.
 *
 * eShoe serves server-rendered HTML fragments and sends no CORS headers, so a
 * browser cannot read it directly. These actions call exactly the endpoints
 * the eShoe "Games in Progress" page calls, then parse the markup into plain
 * objects the UI can render.
 */

const SITE = "https://www.nhpa-eshoe.com";
const REQUEST_TIMEOUT_MS = 20_000;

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

function parseEvents(html: string): EventSummary[] {
  const events: EventSummary[] = [];
  for (const cells of tableRows(html)) {
    if (cells.length < 7) continue;
    const idMatch = /\/Home\/EventSearch\/Event\/(\d+)/.exec(cells[0]);
    if (!idMatch) continue;
    events.push({
      id: Number(idMatch[1]),
      date: text(cells[1]),
      name: text(cells[2]) || "Untitled event",
      status: text(cells[3]),
      city: text(cells[4]),
      charter: text(cells[5]),
      type: text(cells[6]),
    });
  }
  return events;
}

function parseClasses(html: string): EventClass[] {
  const classes: EventClass[] = [];
  for (const cells of tableRows(html)) {
    if (cells.length < 3) continue;
    const idMatch = /eventClassId=(\d+)/i.exec(cells[0]);
    const name = text(cells[1]);
    if (!idMatch || !name) continue;
    classes.push({ id: Number(idMatch[1]), name, playAt: text(cells[2]) });
  }
  return classes;
}

function parseEventName(html: string): string | null {
  const match = /<span class="pl-4[^"]*">([\s\S]*?)<\/span>/.exec(html);
  if (!match) return null;
  const name = text(match[1]);
  return name || null;
}

function parseGames(html: string): GameRow[] {
  const rows: GameRow[] = [];
  let previous = { classLabel: "", game: 0, court: 0 };

  for (const cells of tableRows(html)) {
    if (cells.length < 7) continue;
    const player = text(cells[3]);
    if (!player) continue;

    // eShoe repeats these on every row, but fill them in anyway so a
    // continuation row still lands in the right match.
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
      rgrs: toCount(cells[5]),
      score: toCount(cells[6]),
    });
  }

  return rows;
}

/** First page of upcoming events, optionally filtered by a free-text search. */
export const listEvents = action({
  args: {
    page: v.optional(v.number()),
    filter: v.optional(v.string()),
  },
  handler: async (_ctx, args): Promise<EventPage> => {
    const page = Math.max(1, Math.trunc(args.page ?? 1));
    const html = await getHtml("/Home/EventSearch/EventGridViewBodyPartial", {
      charterId: "",
      filter: (args.filter ?? "").trim(),
      beginDate: "",
      endDate: "",
      page,
    });
    const events = parseEvents(html);
    return { events, page, hasMore: events.length > 0 };
  },
});

/** The event's display name plus every class it is running. */
export const eventInfo = action({
  args: { eventId: v.number() },
  handler: async (_ctx, args): Promise<EventInfo> => {
    const namePromise = getHtml("/Home/FeaturedEvents/EventOptions", {
      EventId: args.eventId,
    })
      .then(parseEventName)
      .catch((error: unknown) => {
        // An unknown id makes EventOptions answer 500; treat that as "no such
        // event" instead of failing the page. Anything else still propagates.
        if (error instanceof Error && /responded 500/.test(error.message)) {
          return null;
        }
        throw error;
      });

    const classesPromise = getHtml(
      "/Home/FeaturedEvents/EventClassesPartial",
      { EventId: args.eventId },
    ).then(parseClasses);

    const [name, classes] = await Promise.all([namePromise, classesPromise]);

    return { eventId: args.eventId, name, classes };
  },
});

/**
 * Every pitcher row for an event.
 *
 * `eventClassId === 0` is eShoe's own "all classes, only what is playing right
 * now" view; a specific class id returns that class in full.
 */
export const games = action({
  args: {
    eventId: v.number(),
    eventClassId: v.optional(v.number()),
  },
  handler: async (_ctx, args): Promise<{ rows: GameRow[] }> => {
    const html = await getHtml("/Home/FeaturedEvents/GamesInProgressPartial", {
      EventId: args.eventId,
      PlayerId: 0,
      EventClassId: args.eventClassId ?? 0,
    });
    return { rows: parseGames(html) };
  },
});
