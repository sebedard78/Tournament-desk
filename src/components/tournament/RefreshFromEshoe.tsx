import { useState } from "react";
import { Loader2, Lock, LockOpen, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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

  const takeScores = (pulled: PulledSetup) => {
    const merged = mergeScores(tournament.id, pulled);
    setPending(null);
    if (!merged) return;
    toast(
      merged.updated === 0 && merged.added === 0
        ? "Scores already match eShoe. Entries and paid left as they are."
        : `Scores refreshed from eShoe — ${merged.updated} game${merged.updated === 1 ? "" : "s"} updated${merged.added > 0 ? `, ${merged.added} added` : ""}. Entries and paid left as they are.`,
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
