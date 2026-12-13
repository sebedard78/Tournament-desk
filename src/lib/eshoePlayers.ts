/**
 * Live player lookup against eShoe.
 *
 * This app stores no player profiles. When the director adds a player to a
 * class, the name and entering average are read from eShoe right then, and
 * only what the draw needs is kept: player id, name, division, entry average.
 * No address, phone, e-mail or card details ever reach this app.
 *
 * eShoe sends no CORS headers, so calls go through `/eshoe-api`, which the Vite
 * dev and preview servers proxy to `https://nhpa-eshoe.com/api` (see
 * `vite.config.ts`, and `eshoe-proxy.ts` for a deployed host). The same
 * fallback as the scoreboard applies: `VITE_ESHOE_API_BASE` points at another
 * host that proxies the same paths.
 */
const DEFAULT_BASE = "/eshoe-api";
const TIMEOUT_MS = 15_000;

const BASE = (import.meta.env.VITE_ESHOE_API_BASE || DEFAULT_BASE).replace(
  /\/+$/,
  "",
);

/** One row of eShoe's player search: `{ id: 20052, text: "20052 Chuck Smith Phoenix OR" }`. */
export type PlayerHit = {
  id: number;
  /** The whole line eShoe prints, id and home town included. */
  text: string;
};

/** What one player record gives us, reduced to what a draw needs. */
export type PlayerCard = {
  playerId: number;
  name: string;
  /** eShoe's ringer percentage, used as the entering average. */
  entryPct: number;
  division: string;
};

/** A non-2xx answer, so a caller can tell "no match" from a real failure. */
class HttpError extends Error {
  status: number;

  constructor(status: number, path: string) {
    super(`eShoe responded ${status} for ${path}`);
    this.status = status;
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  try {
    const response = await fetch(`${BASE}/${path}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new HttpError(response.status, path);
    }
    const text = (await response.text()).trim();
    if (!text.startsWith("[") && !text.startsWith("{")) {
      throw new Error(text || `eShoe sent an empty body for ${path}`);
    }
    return JSON.parse(text) as T;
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

/**
 * Find players by name, town or card number.
 *
 * eShoe answers a bare array, and an unknown name an empty one.
 */
export async function searchPlayers(
  query: string,
  signal?: AbortSignal,
): Promise<PlayerHit[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  let raw: Array<{ id?: number; text?: string }>;
  try {
    raw = await getJson<Array<{ id?: number; text?: string }>>(
      `PlayerQuery/${encodeURIComponent(trimmed)}`,
      signal,
    );
  } catch (error) {
    // eShoe answers 404 when nothing matches, which is not a failure.
    if (error instanceof HttpError && error.status === 404) return [];
    // A 500 means its search fell over — usually a name that matches too much.
    if (error instanceof HttpError && error.status >= 500) {
      throw new Error(
        "eShoe could not answer that search. Try a full name or add the town.",
      );
    }
    throw error;
  }

  return raw
    .filter(
      (hit): hit is { id: number; text: string } =>
        typeof hit?.id === "number" && typeof hit?.text === "string",
    )
    .map((hit) => ({ id: hit.id, text: hit.text }));
}

type WirePlayer = {
  playerID?: number;
  firstName?: string | null;
  lastName?: string | null;
  ringerPercent?: number | null;
  division?: string | null;
};

/** One player's name, average and division — nothing else is used. */
export async function playerCard(
  playerId: number,
  signal?: AbortSignal,
): Promise<PlayerCard> {
  const wire = await getJson<WirePlayer>(`Player/${playerId}`, signal);
  const name = [wire.firstName, wire.lastName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ")
    .trim();
  const pct = typeof wire.ringerPercent === "number" ? wire.ringerPercent : 0;

  return {
    playerId,
    name: name || `Player ${playerId}`,
    entryPct: Math.round(pct * 100) / 100,
    division: (wire.division ?? "").trim(),
  };
}

/**
 * Post finished results to eShoe.
 *
 * This is HSMaster's own route and body (`POST /api/eventresults`); eShoe
 * authorises it with the event id and the posting token the director was
 * given, so nothing here is secret. The write goes through the same
 * same-origin proxy path as the reads.
 */
export async function postResults(
  payload: unknown,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  try {
    const response = await fetch(`${BASE}/eventresults`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    const text = (await response.text()).trim();
    if (!response.ok) {
      throw new Error(
        `eShoe responded ${response.status}${text ? `: ${text}` : ""}`,
      );
    }
    return text || "eShoe accepted the results.";
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}
