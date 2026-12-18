/**
 * eShoe's leaderboard is not JSON: `EventLeaderBoard/{tournament}` returns an
 * HTML page written for a scrolling browser window, with the standings inside
 * a single `<pre>`. The rows are fixed-width text:
 *
 *   A  Class A
 *
 *    #  Player                   St   Won    Lost    Rgr%
 *   --- ------                   --   ---    ----    ----
 *   1.  Joe Rossi                CO   7.0     1.0   55.00
 */

export type LeaderRow = {
  place: number;
  player: string;
  charter: string;
  won: number;
  lost: number;
  ringerPct: number;
};

export type LeaderClass = {
  code: string;
  description: string;
  rows: LeaderRow[];
};

function stripTags(value: string): string {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

/** The `<pre>` body, so the page's stylesheet never reaches the parser. */
function preformatted(html: string): string {
  const match = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  return stripTags(match ? match[1] : html);
}

const CLASS_HEADER = /^([A-Za-z][A-Za-z0-9-]*)\s{2,}(\S.*)$/;
/**
 * A standings line. A singles entry carries a two-letter state after the name,
 * a doubles team does not — `3.  Dan & Jill                0.0     1.0   50.00` —
 * so the state is optional. Requiring it dropped every doubles team.
 */
const STANDING_ROW =
  /^(\d+)\.\s+(.+?)\s{2,}(?:([A-Za-z]{2})\s+)?(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/;

/**
 * A short form for a narrow column: first initial and last name, so
 * "Joe Rossi" becomes "J. Rossi". A doubles team keeps its "&" or "/" and
 * shortens each name on its own. A one-word name stays as it is.
 */
export function abbreviatePlayer(player: string): string {
  return player
    .split(/(\s*[&/]\s*)/)
    .map((part) => {
      const words = part.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2 || /^[&/]$/.test(words[0])) return part;
      return `${words[0][0].toUpperCase()}. ${words[words.length - 1]}`;
    })
    .join("");
}

export function parseLeaderBoard(html: string): LeaderClass[] {
  const classes: LeaderClass[] = [];

  for (const raw of preformatted(html).split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;

    // The table's own caption and rules are not standings.
    if (/^\s*#/.test(line) || /^-+\s/.test(line)) continue;

    const standing = line.match(STANDING_ROW);
    if (standing) {
      const current = classes[classes.length - 1];
      if (!current) continue;
      current.rows.push({
        place: Number(standing[1]),
        player: standing[2].trim(),
        charter: standing[3] ? standing[3].toUpperCase() : "",
        won: Number(standing[4]),
        lost: Number(standing[5]),
        ringerPct: Number(standing[6]),
      });
      continue;
    }

    const header = line.match(CLASS_HEADER);
    if (header) {
      classes.push({
        code: header[1].toUpperCase(),
        description: header[2].trim(),
        rows: [],
      });
    }
  }

  return classes.filter((entry) => entry.rows.length > 0);
}

/** The event's leaderboard, as the HTML page eShoe serves for it. */
export async function leaderBoard(
  eventId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(
    `/eshoe-api/EventLeaderBoard/${encodeURIComponent(eventId)}`,
    { signal, headers: { Accept: "text/html" } },
  );
  if (!response.ok) {
    throw new Error(`eShoe answered ${response.status} for the leaderboard`);
  }
  return response.text();
}
