/**
 * Tournament storage, on this device.
 *
 * The book lives in `localStorage`: no account, no server, and nothing to pay
 * for. "Save a copy" writes every tournament to one JSON file and "Open a copy"
 * reads one back, which is how a book moves to another machine — put the file in
 * Google Drive, on a USB stick or in an e-mail. A copy holds only the eShoe id,
 * name, division and entering average of each player, so no profile travels.
 */
import { useCallback, useSyncExternalStore } from "react";
import {
  mergePulledScores,
  withPulledSetup,
  type PulledSetup,
  type PulledSigned,
  type ScoreMerge,
} from "./eshoeEvent";
import {
  createTournament,
  withTeamEntrants,
  withWaitingList,
  type Tournament,
} from "./tournament";

/** A doubles class shows its teams, never the players a team already holds. */
function tidied(tournament: Tournament): Tournament {
  return {
    ...tournament,
    classes: tournament.classes.map(withTeamEntrants),
  };
}

const KEY = "ringer.tournaments.v1";
const EMPTY: Tournament[] = [];

let cache: Tournament[] | null = null;
const listeners = new Set<() => void>();

function read(): Tournament[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    cache = Array.isArray(parsed)
      ? (parsed as Tournament[]).map(withWaitingList).map(tidied)
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Tournament[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A full quota must not blank the screen; "Save a copy" still gets the book
    // out of the browser.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Every tournament in this browser, newest change first. */
export function useTournaments(): Tournament[] {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function useTournament(id: string | undefined): Tournament | null {
  const list = useTournaments();
  if (!id) return null;
  return list.find((tournament) => tournament.id === id) ?? null;
}

/**
 * Change one tournament and keep it.
 *
 * The change reads the newest stored copy, not the copy of the last render, so
 * two edits in one tick cannot erase each other.
 */
function changeTournament(
  id: string,
  update: (tournament: Tournament) => Tournament,
) {
  let changed = false;
  const next = read().map((tournament) => {
    if (tournament.id !== id) return tournament;
    const updated = update(tournament);
    // A change that keeps the same copy is no change at all: the book is not
    // written and its stamp stays, so an auto refresh that finds nothing new
    // does not look like an edit.
    if (updated === tournament) return tournament;
    changed = true;
    return { ...updated, updatedAt: Date.now() };
  });
  if (changed) write(next);
}

/** One tournament, with an edit function that never loses a field. */
export function useTournamentDraft(id: string | undefined) {
  const tournament = useTournament(id);
  const change = useCallback(
    (update: (tournament: Tournament) => Tournament) => {
      if (!id) return;
      changeTournament(id, update);
    },
    [id],
  );
  return { tournament, missing: Boolean(id) && tournament === null, change };
}

/** Make a tournament and return its id. */
export function useCreateTournament() {
  return useCallback(
    (input: {
      name: string;
      sanctionId?: string;
      date?: string;
      city?: string;
      state?: string;
      director?: string;
    }) => {
      const tournament = createTournament(input);
      write([tournament, ...read()]);
      return tournament.id;
    },
    [],
  );
}

/**
 * Put eShoe's copy of a tournament into the book.
 *
 * An event that is already in the book is refreshed in place, so pulling twice
 * cannot make two copies of the same tournament; anything else is added. The
 * book takes eShoe's classes, players and games as they are, with the scores
 * eShoe has accepted, so a tournament already under way comes across whole.
 */
export function usePullIntoBook() {
  return useCallback((pulled: PulledSetup, signed?: PulledSigned) => {
    const book = read();
    const existing = book.find(
      (tournament) => tournament.eshoeEventId.trim() === pulled.eventId,
    );

    const base =
      existing ??
      createTournament({
        name: pulled.name || `eShoe event ${pulled.eventId}`,
        sanctionId: pulled.sanctionId,
        date: pulled.date,
        director: pulled.director,
      });

    const tournament = tidied(withPulledSetup(base, pulled, signed));
    write(
      existing
        ? book.map((entry) =>
            entry.id === tournament.id
              ? { ...tournament, updatedAt: Date.now() }
              : entry,
          )
        : [tournament, ...book],
    );

    return { id: tournament.id, updated: Boolean(existing) };
  }, []);
}

/**
 * Bring only the scores of one tournament over from eShoe.
 *
 * The roster stays as this browser has it: players, divisions, paid marks and
 * class settings. Only the games take eShoe's score, so scores entered on a
 * machine during the day arrive without undoing work done here.
 */
export function useMergeScores() {
  return useCallback((id: string, pulled: PulledSetup): ScoreMerge | null => {
    let merged: ScoreMerge | null = null;
    changeTournament(id, (tournament) => {
      const result = mergePulledScores(tournament, pulled);
      merged = result.merged;
      // Nothing new from eShoe leaves the book untouched, stamp included.
      return result.merged.changed ? result.tournament : tournament;
    });
    return merged;
  }, []);
}

export function useDeleteTournament() {
  return useCallback((id: string) => {
    write(read().filter((tournament) => tournament.id !== id));
  }, []);
}

/** Every tournament as one file the director can keep or carry. */
export function saveACopy(): Blob {
  return new Blob(
    [JSON.stringify({ version: 1, tournaments: [...read()] }, null, 2)],
    { type: "application/json" },
  );
}

/**
 * Read a copy back in and merge it.
 *
 * A tournament in the file replaces the one held here only when it is newer, so
 * opening an old copy cannot undo work done since. Entries already in this
 * browser that are not in the file stay as they are.
 */
export function openACopy(text: string): { added: number; replaced: number } {
  const parsed = JSON.parse(text) as { tournaments?: unknown };
  const incoming = Array.isArray(parsed?.tournaments) ? parsed.tournaments : [];

  const looksRight = (entry: unknown): entry is Tournament => {
    const candidate = entry as Tournament | null;
    return (
      typeof candidate === "object" &&
      candidate !== null &&
      typeof candidate.id === "string" &&
      typeof candidate.name === "string" &&
      typeof candidate.updatedAt === "number" &&
      Array.isArray(candidate.classes)
    );
  };

  const valid = incoming.filter(looksRight);
  if (valid.length === 0) throw new Error("No tournament in that file");

  const byId = new Map(read().map((tournament) => [tournament.id, tournament]));
  let added = 0;
  let replaced = 0;

  for (const raw of valid) {
    const entry = withWaitingList(raw);
    const held = byId.get(entry.id);
    if (!held) {
      added += 1;
      byId.set(entry.id, entry);
    } else if (entry.updatedAt > held.updatedAt) {
      replaced += 1;
      byId.set(entry.id, entry);
    }
  }

  write([...byId.values()]);
  return { added, replaced };
}
