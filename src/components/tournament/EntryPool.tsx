import { useState } from "react";
import { ArrowDownWideNarrow, Trash2, UserRoundPlus } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PlayerCard } from "@/lib/eshoePlayers";
import {
  enteredPlayers,
  newId,
  placeEntrant,
  removeEntrant,
  sortIntoClasses,
  type Entrant,
  type Tournament,
} from "@/lib/tournament";
import { PlayerSearch } from "./PlayerSearch";

/** The wait-list value in the class picker; a class id is never this. */
const WAITING = "waiting";

/**
 * The one place entries are made.
 *
 * The director searches eShoe here and everyone lands on one list, whatever
 * class they will end up in. "Sort into classes" then splits the field by
 * entering average, and the class picker moves anyone the director wants
 * somewhere else.
 */
export function EntryPool({
  tournament,
  change,
}: {
  tournament: Tournament;
  /** Edits read the newest stored copy, so two quick adds cannot erase one. */
  change: (update: (current: Tournament) => Tournament) => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [sorting, setSorting] = useState(false);

  const players = enteredPlayers(tournament);
  const inClasses = tournament.classes.reduce(
    (total, klass) => total + klass.entrants.length,
    0,
  );
  const drawn = tournament.classes.reduce(
    (total, klass) => total + klass.games.length,
    0,
  );

  const add = (card: PlayerCard) => {
    change((current) => {
      if (
        enteredPlayers(current).some(
          (player) => player.playerId === card.playerId,
        )
      ) {
        return current;
      }
      return {
        ...current,
        entries: [
          ...current.entries,
          {
            id: newId(),
            playerId: card.playerId,
            name: card.name,
            division: card.division,
            entryPct: card.entryPct,
            seed: 0,
            paid: false,
          },
        ],
      };
    });
  };

  const setEntryPct = (entrantId: string, value: number) => {
    change((current) => ({
      ...current,
      entries: current.entries.map((entrant) =>
        entrant.id === entrantId ? { ...entrant, entryPct: value } : entrant,
      ),
    }));
  };

  const place = (entrant: Entrant, classId: string | null) => {
    change((current) => placeEntrant(current, entrant.id, classId));
  };

  const done = () => {
    change(sortIntoClasses);
    setSorting(false);
    toast(`Sorted into ${tournament.classes.length} class${tournament.classes.length === 1 ? "" : "es"}`, {
      description: `${players.length} player${players.length === 1 ? "" : "s"} by entering average, highest first.`,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">
            Tournament entries
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {players.length} player{players.length === 1 ? "" : "s"} entered ·{" "}
            {tournament.entries.length} waiting · {inClasses} in classes. Search
            eShoe here, then sort everyone into the classes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={players.length === 0}
            onClick={() => (drawn > 0 ? setSorting(true) : done())}
          >
            <ArrowDownWideNarrow className="size-3.5" />
            Sort into classes
          </Button>
          <Button size="sm" onClick={() => setSearchOpen(true)}>
            <UserRoundPlus className="size-3.5" />
            Add from eShoe
          </Button>
        </div>
      </div>

      {tournament.entries.length === 0 ? (
        <div className="border border-dashed border-border/70 px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            {players.length === 0
              ? "Nobody entered yet. Add the first player straight from eShoe."
              : "Everyone is in a class. Pick a class below to work on that roster."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-border/70">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Player</TableHead>
                <TableHead className="hidden sm:table-cell">Division</TableHead>
                <TableHead className="w-20">eShoe</TableHead>
                <TableHead className="w-28">Entry %</TableHead>
                <TableHead className="w-32">Class</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {tournament.entries.map((entrant) => (
                <TableRow key={entrant.id}>
                  <TableCell className="font-medium">{entrant.name}</TableCell>
                  <TableCell className="hidden text-[13px] text-muted-foreground sm:table-cell">
                    {entrant.division || "—"}
                  </TableCell>
                  <TableCell className="text-[13px] text-muted-foreground tabular-nums">
                    {entrant.playerId}
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      step={0.01}
                      min={0}
                      max={100}
                      value={entrant.entryPct}
                      onChange={(event) =>
                        setEntryPct(
                          entrant.id,
                          Math.max(0, Number(event.target.value) || 0),
                        )
                      }
                      className="h-8 w-20 tabular-nums"
                      aria-label={`${entrant.name} entering average`}
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={WAITING}
                      onValueChange={(value) => {
                        if (value === WAITING) return;
                        place(entrant, value);
                      }}
                    >
                      <SelectTrigger
                        className="h-8 w-28"
                        aria-label={`Class for ${entrant.name}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={WAITING}>Waiting</SelectItem>
                        {tournament.classes.map((klass) => (
                          <SelectItem key={klass.id} value={klass.id}>
                            Class {klass.name || "—"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        change((current) => removeEntrant(current, entrant.id))
                      }
                      aria-label={`Remove ${entrant.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="text-[11px] leading-5 text-muted-foreground">
        Sort into classes puts everyone in average order, highest average to the
        first class, and shares the field as evenly as it can. A player who
        changes class loses their games in the old class; build the draw again.
      </p>

      <PlayerSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        entered={players.map((player) => player.playerId)}
        into="the tournament entries"
        onAdd={add}
      />

      <AlertDialog open={sorting} onOpenChange={setSorting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sort everyone into classes?</AlertDialogTitle>
            <AlertDialogDescription>
              Classes already have a draw. A player who moves to another class
              loses the games they have in the old one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it as it is</AlertDialogCancel>
            <AlertDialogAction onClick={done}>Sort</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
