import { useMemo, useState } from "react";
import { Loader2, Shuffle, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { courtText, createEshoeGames } from "@/lib/eshoeClasses";
import {
  MAX_POINTS,
  buildDraw,
  classRounds,
  courtNumbers,
  courtsNeeded,
  isDoubles,
  scoredGames,
  type Game,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";

/**
 * The round robin.
 *
 * HSMaster's `Play Singles` built the same thing: circle-method pairing, a
 * court per game, a bye for an odd group. Rebuilding throws away any score
 * already entered, so it asks first.
 *
 * eShoe keeps its own games, so the draw is sent there when it is built. A
 * class that already has games on eShoe keeps them until the director says
 * to replace them, so a build cannot wipe scores from eShoe by accident.
 */
export function DrawPanel({
  tournament,
  klass,
  onChange,
}: {
  tournament: Tournament;
  klass: TournamentClass;
  onChange: (next: TournamentClass) => void;
}) {
  const eventId = tournament.eshoeEventId.trim();
  const doubles = isDoubles(klass);
  const unit = doubles ? "team" : "player";
  // One round robin, or two for a small class.
  const roundCount = classRounds(klass);
  const [askRebuild, setAskRebuild] = useState(false);
  const [askReplace, setAskReplace] = useState(false);
  const [sending, setSending] = useState(false);
  const [eshoeNote, setEshoeNote] = useState("");

  const rounds = useMemo(() => {
    const byRound = new Map<number, Game[]>();
    for (const game of klass.games) {
      const bucket = byRound.get(game.round) ?? [];
      bucket.push(game);
      byRound.set(game.round, bucket);
    }
    // Court order inside a game, so a round reads left to right.
    for (const bucket of byRound.values()) {
      bucket.sort((a, b) => a.court - b.court);
    }
    return [...byRound.entries()].sort((a, b) => a[0] - b[0]);
  }, [klass.games]);

  const names = useMemo(
    () => new Map(klass.entrants.map((entrant) => [entrant.id, entrant.name])),
    [klass.entrants],
  );

  // The draw as eShoe's Create Games form takes it: the courts the round robin
  // uses, the game end and the handicap the class plays under.
  const sendToEshoe = async (draw: Game[], replace: boolean) => {
    if (!eventId || draw.length === 0) return;
    setSending(true);
    try {
      const answer = await createEshoeGames({
        eventId,
        code: klass.name.trim(),
        name: (klass.className?.trim() || klass.name).trim(),
        // The class's own courts first: the desk numbers its courts from one,
        // but eShoe needs the courts the director booked.
        courts: klass.courts?.trim() || courtText({ games: draw }),
        endAt: klass.shoes ?? klass.endAtPoints ?? MAX_POINTS,
        handicapPct: klass.handicapPct,
        rounds: roundCount,
        replace,
      });
      setEshoeNote(answer.message);
      toast.success(answer.message);
    } catch (caught) {
      const note =
        caught instanceof Error ? caught.message : "eShoe did not take the games.";
      setEshoeNote(note);
      toast.error("eShoe did not take the draw", { description: note });
    } finally {
      setSending(false);
    }
  };

  const build = () => {
    // The class's own courts, so a game on court 3 in eShoe reads court 3 here.
    const games = buildDraw(
      klass.entrants,
      roundCount,
      courtNumbers(klass.courts),
    );
    onChange({ ...klass, games });
    const rounds = new Set(games.map((game) => game.round)).size;
    toast.success("Draw built", {
      description: `${klass.entrants.length} ${unit}s, ${rounds} round${rounds === 1 ? "" : "s"}, ${games.length} game${games.length === 1 ? "" : "s"}.`,
    });
    // Doubles games are made in eShoe; the desk keeps its own draw and takes
    // the team scores from eShoe on a refresh.
    if (doubles) {
      setEshoeNote("Doubles: the desk keeps this draw. Make the doubles games in eShoe.");
      return;
    }
    void sendToEshoe(games, false);
  };

  const requestBuild = () => {
    if (klass.games.length > 0 && scoredGames(klass) > 0) {
      setAskRebuild(true);
      return;
    }
    build();
  };

  if (klass.entrants.length < 2) {
    return (
      <div className="border border-dashed border-border/70 px-5 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          A draw needs at least two {doubles ? "teams" : "players"}. Add them on
          the Entries tab.
        </p>
      </div>
    );
  }

  const games = klass.games.length;
  const scored = scoredGames(klass);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">
            {roundCount === 2 ? "Double round robin" : "Round robin"}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {klass.entrants.length} {unit}s · {courtsNeeded(klass.entrants.length)}{" "}
            court{courtsNeeded(klass.entrants.length) === 1 ? "" : "s"} per round
            {games > 0 ? ` · ${games} games, ${scored} scored` : ""}
          </p>
          <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
            {doubles
              ? eshoeNote ||
                "Doubles: the desk keeps this draw. Make the doubles games in eShoe."
              : !eventId
                ? "Set the eShoe event id on Setup to send the draw to eShoe."
                : sending
                  ? "Sending the games to eShoe."
                  : eshoeNote || "Building the draw makes the same games in eShoe."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div
            className="flex items-center gap-1 border border-border/70 p-0.5"
            role="group"
            aria-label="Rounds"
          >
            {[1, 2].map((value) => (
              <Button
                key={value}
                size="sm"
                variant={roundCount === value ? "secondary" : "ghost"}
                aria-pressed={roundCount === value}
                onClick={() => onChange({ ...klass, rounds: value })}
              >
                {value === 1 ? "Single" : "Double"}
              </Button>
            ))}
          </div>
          {games > 0 ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onChange({ ...klass, games: [] })}
            >
              <Trash2 className="size-3.5" />
              Clear draw
            </Button>
          ) : null}
          {games > 0 && eventId && !doubles ? (
            <Button
              size="sm"
              variant="outline"
              disabled={sending}
              onClick={() => setAskReplace(true)}
            >
              {sending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              Replace games in eShoe
            </Button>
          ) : null}
          <Button size="sm" onClick={requestBuild}>
            <Shuffle className="size-3.5" />
            {games > 0 ? "Build again" : "Build draw"}
          </Button>
        </div>
      </div>

      {games === 0 ? (
        <div className="border border-dashed border-border/70 px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            No draw yet. Build it once the entries are final.
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Pairs are made by the circle method, seeded by entering average. An
            odd number of players gives one bye each round.
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Single plays every pair once. Double plays every pair twice, which
            suits a small class.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {rounds.map(([round, roundGames]) => (
            <div key={round}>
              <div className="mb-2 flex items-center gap-2">
                <h3 className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Game {round}
                </h3>
                <span className="text-[11px] text-muted-foreground">
                  {roundGames.length} match
                  {roundGames.length === 1 ? "" : "es"}
                </span>
              </div>
              <div className="overflow-x-auto border border-border/70">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">Court</TableHead>
                      <TableHead>Match</TableHead>
                      <TableHead className="w-24">Score</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {roundGames.map((game) => {
                      const done =
                        game.p1Points !== null &&
                        game.p2Points !== null &&
                        game.p1Ringers !== null &&
                        game.p2Ringers !== null;
                      return (
                        <TableRow key={game.id}>
                          <TableCell className="text-muted-foreground tabular-nums">
                            {game.court}
                          </TableCell>
                          <TableCell className="text-sm">
                            <span className="font-medium">
                              {names.get(game.p1Id) ?? "Removed player"}
                            </span>
                            <span className="px-2 text-muted-foreground">vs</span>
                            <span className="font-medium">
                              {names.get(game.p2Id) ?? "Removed player"}
                            </span>
                          </TableCell>
                          <TableCell>
                            {done ? (
                              <span className="text-[13px] tabular-nums text-foreground">
                                {game.p1Points}–{game.p2Points}
                              </span>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">
                                {game.approved ? "Final" : "Open"}
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>
      )}

      <AlertDialog open={askReplace} onOpenChange={setAskReplace}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the games in eShoe?</AlertDialogTitle>
            <AlertDialogDescription>
              eShoe deletes every game it has for class {klass.name}, then gets
              this draw: {games} game{games === 1 ? "" : "s"} on courts{" "}
              {klass.courts?.trim() || courtText(klass) || "the class's"}. Scores
              already on eShoe for this class are lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep eShoe as it is</AlertDialogCancel>
            <AlertDialogAction onClick={() => void sendToEshoe(klass.games, true)}>
              Replace them
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={askRebuild} onOpenChange={setAskRebuild}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start the draw again?</AlertDialogTitle>
            <AlertDialogDescription>
              {scored} game{scored === 1 ? "" : "s"} already have a score and will
              be lost. The entries stay as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the draw</AlertDialogCancel>
            <AlertDialogAction onClick={build}>Build again</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
