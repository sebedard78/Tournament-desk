import { hasStarted, type GamePair } from "@/lib/gamepair";
import { applyLiveRows, findRows, type LiveRow } from "@/lib/eshoeWeb";

/** How many refreshes a started game must be missing before it counts as over. */
export const MISSES_BEFORE_FINAL = 2;

/** One court on the board, and the game sitting on it right now. */
export type CourtSlot = {
  /** Stable for the life of the slot, so rolling over does not remount a panel. */
  key: string;
  pair: GamePair;
  /** Consecutive refreshes that did not list this game. */
  missing: number;
  /** The game has left the live page; show it as Final until it rolls over. */
  done: boolean;
  /** Nothing further is drawn on this court, so the Final panel stays put. */
  settled: boolean;
};

/**
 * Fold one round of the live page into the slots.
 *
 * A game counts as finished when the page has stopped listing it *and* it had
 * already started. Absence on its own is not enough: a game that has not begun
 * is absent too, and calling that Final would skip a game nobody has thrown
 * yet. Two consecutive misses are required so a single empty or truncated
 * response cannot end a game that is still being scored.
 *
 * Only the public page is consulted, so this cannot influence a game.
 */
export function applyRefresh(
  slots: CourtSlot[],
  rowsFor: (pair: GamePair) => LiveRow[],
): CourtSlot[] {
  return slots.map((slot) => {
    if (slot.done) return slot;

    const rows = rowsFor(slot.pair);
    const { p1, p2 } = findRows(slot.pair, rows);

    if (p1 || p2) {
      const [pair] = applyLiveRows([slot.pair], rows);
      return { ...slot, pair, missing: 0 };
    }

    const missing = slot.missing + 1;
    if (missing >= MISSES_BEFORE_FINAL && hasStarted(slot.pair)) {
      return {
        ...slot,
        pair: { ...slot.pair, Approved: true },
        missing: 0,
        done: true,
      };
    }
    return { ...slot, missing };
  });
}

/**
 * Which game on a court follows the one that just finished.
 *
 * Draws are ordered by game number, so the next game is the lowest number above
 * the finished one — not simply the next array entry, which could be a game
 * that was moved or re-drawn. `null` means the court is done for now.
 */
export function nextGameAfter(
  finished: GamePair,
  draw: { gameId: number; game: number; gameGUID: string }[],
): { gameId: number; game: number; gameGUID: string } | null {
  const later = draw
    .filter((entry) => entry.game > finished.Game)
    .sort((a, b) => a.game - b.game);
  return later[0] ?? null;
}
