import { useEffect, useRef, useState } from "react";
import { Loader2, Lock, LockOpen, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  eshoeClassDetails,
  eshoeSessionState,
} from "@/lib/eshoeClasses";
import {
  countPulledPlayers,
  pullSetup,
  type PulledSetup,
  type PulledSigned,
} from "@/lib/eshoeEvent";
import type { Tournament } from "@/lib/tournament";
import { useMergeScores, usePullIntoBook } from "@/lib/tournamentStore";
import { cn } from "@/lib/utils";

/** What one side of the comparison holds: players in classes and games scored. */
type Counts = { players: number; scored: number };

function countTournament(tournament: Tournament): Counts {
  return {
    players: tournament.classes.reduce(
      (sum, klass) => sum + klass.entrants.length,
      0,
    ),
    scored: tournament.classes.reduce(
      (sum, klass) =>
        sum +
        klass.games.filter(
          (game) => game.p1Points !== null && game.p2Points !== null,
        ).length,
      0,
    ),
  };
}

function countPulled(pulled: PulledSetup, signed?: PulledSigned): Counts {
  return {
    players: countPulledPlayers(pulled, signed),
    scored: pulled.classes.reduce(
      (sum, entry) =>
        sum +
        entry.games.filter(
          (game) => game.p1Points !== null && game.p2Points !== null,
        ).length,
      0,
    ),
  };
}

/**
 * Bring the newest copy of this tournament over from eShoe.
 *
 * Before play, a refresh takes eShoe's whole copy: the classes, the players and
 * every game. Once play has started the roster is fixed, so a refresh brings
 * the scores only — the players, their divisions, their paid marks and the
 * class settings stay as the director has them here. The lock pins that down
 * before the first game, so a refresh is always scores only.
 *
 * eShoe is the record for the scores, so a score only refresh takes the points
 * and ringers eShoe has and never blanks a local score that has not been sent.
 * A game eShoe has that the book does not is added with its score.
 *
 * The auto refresh checkbox does a score only refresh every 30 seconds. It
 * never replaces the whole copy and never opens the dialog, so the entries and
 * the class settings stay as the director has them here.
 */
export function RefreshFromEshoe({
  tournament,
  onLockChange,
}: {
  tournament: Tournament;
  onLockChange: (locked: boolean) => void;
}) {
  const pullIntoBook = usePullIntoBook();
  const mergeScores = useMergeScores();
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const lastError = useRef<string | null>(null);
  const lastSkipped = useRef(0);
  const [pending, setPending] = useState<{
    pulled: PulledSetup;
    signed?: PulledSigned;
  } | null>(null);

  const here = countTournament(tournament);
  const started = here.scored > 0;
  const scoresOnly = tournament.locked || started;

  // Signed in, the class form adds the time, courts and division that the
  // public reads leave out, and the players page adds each division and the
  // roster of a class whose draw is not made yet.
  const readSigned = async (
    eventId: string,
  ): Promise<PulledSigned | undefined> => {
    try {
      if ((await eshoeSessionState()).signedIn) {
        return await eshoeClassDetails(eventId);
      }
    } catch {
      return undefined;
    }
    return undefined;
  };

  const takeWhole = async (pulled: PulledSetup, signed?: PulledSigned) => {
    const from = countPulled(pulled, signed);
    pullIntoBook(pulled, signed);
    setPending(null);
    toast(
      `Refreshed from eShoe — ${pulled.classes.length} class${pulled.classes.length === 1 ? "" : "es"}, ${from.players} player${from.players === 1 ? "" : "s"}, ${from.scored} game${from.scored === 1 ? "" : "s"} scored`,
    );
  };

  const skippedNote = (skipped: number) =>
    skipped > 0
      ? `${skipped} scored eShoe game${skipped === 1 ? "" : "s"} skipped: the teams here do not match eShoe's teams.`
      : "";

  const takeScores = (pulled: PulledSetup) => {
    const merged = mergeScores(tournament.id, pulled);
    setPending(null);
    if (!merged) return;
    const skipped = skippedNote(merged.skipped);
    if (merged.updated === 0 && merged.added === 0) {
      toast(
        skipped || "Scores already match eShoe. Entries and paid left as they are.",
      );
      return;
    }
    toast(
      `Scores refreshed from eShoe — ${merged.updated} game${merged.updated === 1 ? "" : "s"} updated${merged.added > 0 ? `, ${merged.added} added` : ""}. Entries and paid left as they are.${skipped ? ` ${skipped}` : ""}`,
    );
  };

  const refresh = async () => {
    if (busy) return;
    const eventId = tournament.eshoeEventId.trim();
    if (!eventId) {
      toast.error(
        "This tournament has no eShoe event id. Add it on the Send tab.",
      );
      return;
    }

    setBusy(true);
    try {
      const pulled = await pullSetup(eventId);
      if (tournament.locked) {
        takeScores(pulled);
        return;
      }

      const signed = await readSigned(eventId);
      const from = countPulled(pulled, signed);
      if (started || from.scored < here.scored || from.players < here.players) {
        setPending({ pulled, signed });
        return;
      }
      await takeWhole(pulled, signed);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  // Auto refresh: scores only, every 30 seconds. A tick that finds nothing new
  // stays quiet, and a failure is named once until it changes.
  useEffect(() => {
    if (!auto) return;
    const eventId = tournament.eshoeEventId.trim();
    if (!eventId) return;

    let stopped = false;
    let running = false;

    const tick = async () => {
      if (running || stopped) return;
      running = true;
      try {
        const pulled = await pullSetup(eventId);
        if (stopped) return;
        const merged = mergeScores(tournament.id, pulled);
        lastError.current = null;
        if (merged && (merged.updated > 0 || merged.added > 0)) {
          lastSkipped.current = merged.skipped;
          const skipped = skippedNote(merged.skipped);
          toast(
            merged.updated === 0
              ? `Scores refreshed from eShoe — ${merged.added} game${merged.added === 1 ? "" : "s"} added.${skipped ? ` ${skipped}` : ""}`
              : `Scores refreshed from eShoe — ${merged.updated} game${merged.updated === 1 ? "" : "s"} updated${merged.added > 0 ? `, ${merged.added} added` : ""}.${skipped ? ` ${skipped}` : ""}`,
          );
        } else if (merged && merged.skipped > 0 && lastSkipped.current !== merged.skipped) {
          // A team mismatch is named once, not on every tick.
          lastSkipped.current = merged.skipped;
          toast(skippedNote(merged.skipped));
        } else if (merged && merged.skipped === 0) {
          lastSkipped.current = 0;
        }
      } catch (error) {
        if (stopped) return;
        const message = error instanceof Error ? error.message : String(error);
        if (lastError.current !== message) {
          lastError.current = message;
          toast.error(message);
        }
      } finally {
        running = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 30_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [auto, tournament.eshoeEventId, tournament.id, mergeScores]);

  const hasEventId = tournament.eshoeEventId.trim() !== "";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={refresh}
          disabled={busy}
          className="uppercase tracking-[0.14em]"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
          {scoresOnly ? "Refresh scores" : "Refresh from eShoe"}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => onLockChange(!tournament.locked)}
          title="While entries are locked, a refresh from eShoe brings only scores."
          aria-pressed={tournament.locked}
          className={
            tournament.locked
              ? "border-warm/70 uppercase tracking-[0.14em] text-warm"
              : "uppercase tracking-[0.14em] text-muted-foreground"
          }
        >
          {tournament.locked ? (
            <Lock className="size-3.5" />
          ) : (
            <LockOpen className="size-3.5" />
          )}
          {tournament.locked ? "Entries locked" : "Lock entries"}
        </Button>

        <div
          className="flex items-center gap-2"
          title={
            hasEventId
              ? "Refresh the scores from eShoe every 30 seconds. Entries and class settings stay as they are."
              : "Add the eShoe event id on the Send tab to refresh scores."
          }
        >
          <Checkbox
            id="auto-refresh-scores"
            checked={auto}
            onCheckedChange={(checked) => setAuto(checked === true)}
            disabled={!hasEventId}
            aria-label="Auto refresh scores every 30 seconds"
          />
          <label
            htmlFor="auto-refresh-scores"
            className={cn(
              "cursor-pointer text-[11px] uppercase tracking-[0.14em]",
              auto ? "text-foreground" : "text-muted-foreground",
              !hasEventId && "cursor-not-allowed opacity-50",
            )}
          >
            Auto refresh scores (30s)
          </label>
        </div>
      </div>

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="tracking-tight">
              Refresh from eShoe?
            </DialogTitle>
            <DialogDescription>
              {started
                ? "This tournament has started. A score refresh keeps the entries, divisions and paid marks as they are here."
                : "eShoe has less than this browser for this event, so taking its whole copy replaces work that has not been sent."}
            </DialogDescription>
          </DialogHeader>

          {pending ? (
            <ul className="space-y-1 text-[13px]">
              <li>
                <span className="text-muted-foreground">Players</span> eShoe{" "}
                {countPulled(pending.pulled, pending.signed).players} · this
                browser {here.players}
              </li>
              <li>
                <span className="text-muted-foreground">Games scored</span>{" "}
                eShoe {countPulled(pending.pulled, pending.signed).scored} · this
                browser {here.scored}
              </li>
            </ul>
          ) : null}

          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setPending(null)}>
              Keep this copy
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!pending) return;
                void readSigned(pending.pulled.eventId).then((signed) =>
                  takeWhole(pending.pulled, signed ?? pending.signed),
                );
              }}
            >
              Replace everything
            </Button>
            {started ? (
              <Button onClick={() => pending && takeScores(pending.pulled)}>
                Refresh scores only
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
