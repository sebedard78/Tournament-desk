import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_POINTS, RANK_METHODS, type TournamentClass } from "@/lib/tournament";

/** eShoe's divisions, by the code its class form takes. */
const DIVISIONS: Array<[string, string]> = [
  ["NN", "Any"],
  ["AM", "Men"],
  ["AW", "Women"],
  ["AX", "Exempt"],
  ["CA", "Cadets"],
  ["CB", "Cadet boys"],
  ["CG", "Cadet girls"],
  ["EM", "Elder men"],
  ["EW", "Elder women"],
  ["JB", "Junior boys"],
  ["JG", "Junior girls"],
  ["JR", "Juniors"],
  ["MX", "Mixed"],
  ["SM", "Senior men"],
  ["SW", "Senior women"],
];

/** eShoe's pairing formats. */
const PAIRINGS: Array<[number, string]> = [
  [1, "Round robin"],
  [2, "Single elimination"],
  [3, "Double elimination"],
];

/**
 * The class rules that change the draw and the standings.
 *
 * They sit above the tabs rather than inside one, because the director edits
 * them while looking at the scores they change. Every field here is also a
 * field on eShoe's class form, so a class sent from the desk carries the same
 * setup the director sees on eShoe.
 */
export function ClassSettings({
  klass,
  onChange,
}: {
  klass: TournamentClass;
  onChange: (next: TournamentClass) => void;
}) {
  const endsOnShoes = klass.shoes !== null;
  const endAt = klass.shoes ?? klass.endAtPoints ?? MAX_POINTS;

  return (
    <div className="grid gap-4 border border-border/70 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1.5">
        <Label htmlFor="class-name">Class code</Label>
        <Input
          id="class-name"
          value={klass.name}
          maxLength={12}
          onChange={(event) => onChange({ ...klass, name: event.target.value })}
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          The short code on the sheet: A, B, 30 FT.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-longname">Class name</Label>
        <Input
          id="class-longname"
          value={klass.className ?? ""}
          maxLength={50}
          placeholder={klass.name || "Same as the code"}
          onChange={(event) =>
            onChange({ ...klass, className: event.target.value })
          }
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          eShoe prints this beside the code. Blank uses the code.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-date">Class date</Label>
        <Input
          id="class-date"
          type="date"
          value={klass.playDate ?? ""}
          onChange={(event) =>
            onChange({ ...klass, playDate: event.target.value })
          }
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          Blank uses the tournament date.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-time">Time of play</Label>
        <Input
          id="class-time"
          type="time"
          value={klass.timeOfPlay ?? ""}
          onChange={(event) =>
            onChange({ ...klass, timeOfPlay: event.target.value })
          }
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          On the tournament date. Blank keeps the time eShoe has.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-handicap">Handicap %</Label>
        <Input
          id="class-handicap"
          type="number"
          min={0}
          max={100}
          value={klass.handicapPct}
          onChange={(event) =>
            onChange({
              ...klass,
              handicapPct: Math.min(100, Math.max(0, Number(event.target.value) || 0)),
            })
          }
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          0 is scratch. 100 gives the lowest average the whole gap to the best
          average in the class. The desk only prints these points on the cards;
          it never adds them to a score. The scorekeeper writes the final score
          with the handicap already in it.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-end">Game ends at</Label>
        <Select
          value={endsOnShoes ? "shoes" : "points"}
          onValueChange={(value) =>
            onChange(
              value === "points"
                ? {
                    ...klass,
                    endAtPoints: klass.shoes ?? klass.endAtPoints ?? MAX_POINTS,
                    shoes: null,
                  }
                : { ...klass, shoes: klass.endAtPoints ?? 40 },
            )
          }
        >
          <SelectTrigger id="class-end">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="shoes">Shoes pitched</SelectItem>
            <SelectItem value="points">Points scored</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-[11px] leading-4 text-muted-foreground">
          eShoe takes one or the other, not both.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-endat">End at</Label>
        <Input
          id="class-endat"
          type="number"
          min={1}
          max={100}
          value={endAt}
          onChange={(event) => {
            const next = Math.min(100, Math.max(1, Math.floor(Number(event.target.value)) || 1));
            onChange(
              endsOnShoes ? { ...klass, shoes: next } : { ...klass, endAtPoints: next },
            );
          }}
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          {endsOnShoes
            ? "Shoes a game, used for ringer percentage."
            : "Points a game. Score entry then takes the shoes pitched in each game."}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-rank">Tie-break order</Label>
        <Select
          value={klass.rankMethod}
          onValueChange={(value) => onChange({ ...klass, rankMethod: value })}
        >
          <SelectTrigger id="class-rank">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANK_METHODS.map((method) => (
              <SelectItem key={method.id} value={method.id}>
                {method.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] leading-4 text-muted-foreground">
          Won, then lost, then this order.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-format">Format</Label>
        <Select
          value={klass.format === "doubles" ? "doubles" : "singles"}
          onValueChange={(value) =>
            onChange({
              ...klass,
              format: value === "doubles" ? "doubles" : "singles",
            })
          }
        >
          <SelectTrigger id="class-format">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="singles">Singles</SelectItem>
            <SelectItem value="doubles">Doubles</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-[11px] leading-4 text-muted-foreground">
          HSMaster's Format column. Doubles entries are teams: a team name and
          two players. The class is marked doubles by itself when a pull finds
          eShoe's team ids on the games.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-pairing">Pairing format</Label>
        <Select
          value={String(klass.pairing ?? 1)}
          onValueChange={(value) =>
            onChange({ ...klass, pairing: Number(value) })
          }
        >
          <SelectTrigger id="class-pairing">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAIRINGS.map(([value, label]) => (
              <SelectItem key={value} value={String(value)}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-courts">Courts</Label>
        <Input
          id="class-courts"
          value={klass.courts ?? ""}
          placeholder="1-4 or 1,2,3"
          onChange={(event) => onChange({ ...klass, courts: event.target.value })}
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          Blank keeps the courts eShoe has.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="class-division">Division</Label>
        <Select
          value={klass.division ?? "NN"}
          onValueChange={(value) => onChange({ ...klass, division: value })}
        >
          <SelectTrigger id="class-division">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DIVISIONS.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
