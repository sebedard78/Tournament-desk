import { ArrowDownWideNarrow, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Entrant, TournamentClass } from "@/lib/tournament";

/**
 * The class roster.
 *
 * Players are entered on the tournament entries list, not here: this is where
 * a class is read and adjusted. Taking a player out puts them back on that
 * list, so no entry is lost by mistake.
 */
export function EntriesPanel({
  klass,
  onChange,
  onReturn,
}: {
  klass: TournamentClass;
  onChange: (next: TournamentClass) => void;
  onReturn: (entrant: Entrant) => void;
}) {
  const patch = (entrantId: string, changes: Partial<Entrant>) => {
    onChange({
      ...klass,
      entrants: klass.entrants.map((entrant) =>
        entrant.id === entrantId ? { ...entrant, ...changes } : entrant,
      ),
    });
  };

  const takeOut = (entrant: Entrant) => {
    const lost = klass.games.filter(
      (game) => game.p1Id === entrant.id || game.p2Id === entrant.id,
    ).length;
    onReturn(entrant);
    toast(`${entrant.name} is back on the entries list`, {
      description:
        lost > 0
          ? `${lost} game${lost === 1 ? "" : "s"} taken out of the draw. Build the draw again.`
          : undefined,
    });
  };

  const seedByAverage = () => {
    const ordered = [...klass.entrants].sort(
      (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
    );
    onChange({
      ...klass,
      entrants: ordered.map((entrant, index) => ({
        ...entrant,
        seed: index + 1,
      })),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">
            Class {klass.name || "—"} entries
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {klass.entrants.length} player
            {klass.entrants.length === 1 ? "" : "s"} in this class. Entry average
            comes from eShoe and can be corrected here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={seedByAverage}>
            <ArrowDownWideNarrow className="size-3.5" />
            Seed by average
          </Button>
        </div>
      </div>

      {klass.entrants.length === 0 ? (
        <div className="border border-dashed border-border/70 px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            No player in this class. Add players on the entries list, then sort
            them into classes.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-border/70">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Seed</TableHead>
                <TableHead>Player</TableHead>
                <TableHead className="hidden sm:table-cell">Division</TableHead>
                <TableHead className="w-20">eShoe</TableHead>
                <TableHead className="w-28">Entry %</TableHead>
                <TableHead className="w-16">Paid</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {klass.entrants.map((entrant) => (
                <TableRow key={entrant.id}>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {entrant.seed}
                  </TableCell>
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
                        patch(entrant.id, {
                          entryPct: Math.max(
                            0,
                            Number(event.target.value) || 0,
                          ),
                        })
                      }
                      className="h-8 w-20 tabular-nums"
                      aria-label={`${entrant.name} entering average`}
                    />
                  </TableCell>
                  <TableCell>
                    <Checkbox
                      checked={entrant.paid}
                      onCheckedChange={(checked) =>
                        patch(entrant.id, { paid: checked === true })
                      }
                      aria-label={`${entrant.name} paid`}
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      onClick={() => takeOut(entrant)}
                      aria-label={`Take ${entrant.name} out of class ${klass.name}`}
                    >
                      <Undo2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {klass.games.length > 0 ? (
        <p className="text-[11px] leading-5 text-muted-foreground">
          Moving a player after the draw is built leaves the other games in
          place. Build the draw again to pair the class fresh.
        </p>
      ) : null}
    </div>
  );
}
