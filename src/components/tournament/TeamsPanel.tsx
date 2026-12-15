import { useState } from "react";
import { ArrowDownWideNarrow, Plus, Trash2, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  partnersLabel,
  teamEntrant,
  type Entrant,
  type TeamPlayer,
  type TournamentClass,
} from "@/lib/tournament";
import { PlayerSearch } from "./PlayerSearch";

/** The surname on an eShoe card: "Lachelle Cook" gives "Cook". */
function surname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? "";
}

/** A first team name from the two surnames, as HSMaster shows it. */
function suggestedName(first: PlayerCard | null, second: PlayerCard | null): string {
  return [first, second]
    .filter((card): card is PlayerCard => card !== null)
    .map((card) => surname(card.name))
    .join(" / ");
}

function toPartner(card: PlayerCard): TeamPlayer {
  return {
    playerId: card.playerId,
    name: card.name,
    entryPct: card.entryPct,
    division: card.division || undefined,
  };
}

/**
 * The teams of a doubles class, as on HSMaster's Teams page.
 *
 * A team is a name and two players, highest average first. The team enters the
 * class as one row: the draw, the scores and the standings all work on the
 * team, and the class prints the team name with its partners under it.
 */
export function TeamsPanel({
  klass,
  onChange,
}: {
  klass: TournamentClass;
  onChange: (next: TournamentClass) => void;
}) {
  const [teamName, setTeamName] = useState("");
  const [first, setFirst] = useState<PlayerCard | null>(null);
  const [second, setSecond] = useState<PlayerCard | null>(null);
  const [picking, setPicking] = useState<"first" | "second" | null>(null);

  const entered = klass.entrants
    .flatMap((entrant) => entrant.partners ?? [])
    .map((player) => player.playerId);

  const pick = (card: PlayerCard) => {
    if (picking === "first") setFirst(card);
    if (picking === "second") setSecond(card);
    setPicking(null);
  };

  const addTeam = () => {
    if (!first || !second) {
      toast.error("Pick both partners for the team");
      return;
    }
    if (first.playerId === second.playerId) {
      toast.error("A team needs two different players");
      return;
    }
    const name = teamName.trim() || suggestedName(first, second);

    // The two players may already be in the class on their own, each pulled
    // from eShoe as one row. They are not teams, so they leave when the team
    // takes them, and their games leave with them.
    const taken = new Set([first.playerId, second.playerId]);
    const kept = klass.entrants.filter(
      (entry) =>
        (entry.partners?.length ?? 0) > 0 || !taken.has(entry.playerId),
    );
    const gone = new Set(
      klass.entrants
        .filter((entry) => !kept.includes(entry))
        .map((entry) => entry.id),
    );
    const entrant = teamEntrant({
      name,
      partners: [toPartner(first), toPartner(second)],
      seed: kept.length + 1,
    });
    onChange({
      ...klass,
      entrants: [...kept, entrant].map((entry, index) => ({
        ...entry,
        seed: index + 1,
      })),
      games: klass.games.filter(
        (game) => !gone.has(game.p1Id) && !gone.has(game.p2Id),
      ),
    });
    setTeamName("");
    setFirst(null);
    setSecond(null);
    toast(`Team ${name} entered`, {
      description: `${partnersLabel(entrant)} · entering average ${entrant.entryPct.toFixed(2)}%.`,
    });
  };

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
    onChange({
      ...klass,
      entrants: klass.entrants
        .filter((entry) => entry.id !== entrant.id)
        .map((entry, index) => ({ ...entry, seed: index + 1 })),
      games: klass.games.filter(
        (game) => game.p1Id !== entrant.id && game.p2Id !== entrant.id,
      ),
    });
    toast(`Team ${entrant.name} taken out`, {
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

  const slot = (which: "first" | "second", card: PlayerCard | null) => (
    <div className="space-y-1.5">
      <Label>{which === "first" ? "Player 1" : "Player 2"}</Label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9 w-full justify-start truncate font-normal"
        onClick={() => setPicking(which)}
      >
        <UserRoundPlus className="size-3.5" />
        {card ? `${card.name} · ${card.entryPct.toFixed(2)}%` : "Pick a player"}
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-medium tracking-tight">
          Class {klass.name || "—"} teams
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {klass.entrants.length} team{klass.entrants.length === 1 ? "" : "s"} in
          this class. A team is a name and two players. Its entering average is
          the two partners' averages averaged, as eShoe shows it.
        </p>
      </div>

      <div className="grid gap-3 border border-border/70 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="team-name">Team name</Label>
          <Input
            id="team-name"
            value={teamName}
            maxLength={50}
            placeholder={suggestedName(first, second) || "Gegg / Steinke"}
            onChange={(event) => setTeamName(event.target.value)}
          />
        </div>
        {slot("first", first)}
        {slot("second", second)}
        <div className="flex items-end">
          <Button size="sm" className="h-9 w-full" onClick={addTeam}>
            <Plus className="size-3.5" />
            Add team
          </Button>
        </div>
      </div>

      {klass.entrants.length === 0 ? (
        <div className="border border-dashed border-border/70 px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            No team in this class. Make a team with two players from eShoe,
            then build the draw.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={seedByAverage}>
              <ArrowDownWideNarrow className="size-3.5" />
              Seed by average
            </Button>
          </div>
          <div className="overflow-x-auto border border-border/70">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">Seed</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Partners</TableHead>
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
                    <TableCell>
                      <Input
                        value={entrant.name}
                        maxLength={50}
                        onChange={(event) =>
                          patch(entrant.id, { name: event.target.value })
                        }
                        className="h-8 w-44"
                        aria-label={`${entrant.name} team name`}
                      />
                    </TableCell>
                    <TableCell className="text-[13px] text-muted-foreground">
                      {(entrant.partners ?? []).map((player) => (
                        <span key={player.playerId} className="block">
                          {player.name}{" "}
                          <span className="tabular-nums">
                            #{player.playerId} · {player.entryPct.toFixed(2)}%
                          </span>
                        </span>
                      ))}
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
                        aria-label={`Take team ${entrant.name} out of class ${klass.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {klass.games.length > 0 ? (
        <p className="text-[11px] leading-5 text-muted-foreground">
          Moving a team after the draw is built leaves the other games in place.
          Build the draw again to pair the class fresh.
        </p>
      ) : null}

      <PlayerSearch
        open={picking !== null}
        onOpenChange={(open) => {
          if (!open) setPicking(null);
        }}
        entered={entered}
        into="a doubles team"
        onAdd={pick}
      />
    </div>
  );
}
