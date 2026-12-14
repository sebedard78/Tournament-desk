import { useMemo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  RANK_METHODS,
  classBase,
  isDoubles,
  partnersLabel,
  scoredGames,
  standings,
  type TournamentClass,
} from "@/lib/tournament";

/**
 * The standings sheet.
 *
 * Places follow the class's tie-break order. Points are the scores as typed:
 * the desk never adds the handicap, because the scorekeeper writes the final
 * score with the handicap already in it. The Hcp column only shows the points
 * a player may add, so the sheet can be checked.
 */
export function StandingsPanel({ klass }: { klass: TournamentClass }) {
  const rows = useMemo(() => standings(klass), [klass]);
  const scored = scoredGames(klass);
  const method =
    RANK_METHODS.find((entry) => entry.id === klass.rankMethod) ??
    RANK_METHODS[0];
  const handicap = klass.handicapPct > 0;

  if (klass.entrants.length === 0) {
    return (
      <div className="border border-dashed border-border/70 px-5 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          Nobody entered yet, so there are no standings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">Standings</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {scored} game{scored === 1 ? "" : "s"} counted · tie-break:{" "}
            {method.label.toLowerCase()}
          </p>
        </div>
        {handicap ? (
          <span className="text-[11px] uppercase tracking-[0.16em] text-warm">
            Handicap {klass.handicapPct}% · best average{" "}
            {classBase(klass).toFixed(2)}%
          </span>
        ) : (
          <span className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Scratch class
          </span>
        )}
      </div>

      <div className="overflow-x-auto border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">#</TableHead>
              <TableHead>{isDoubles(klass) ? "Team" : "Player"}</TableHead>
              <TableHead className="w-20">Won</TableHead>
              <TableHead className="w-20">Lost</TableHead>
              <TableHead className="w-20">Points</TableHead>
              <TableHead className="w-20">Rgrs</TableHead>
              <TableHead className="w-20">Rgr %</TableHead>
              <TableHead className="w-24">Over avg</TableHead>
              {handicap ? <TableHead className="w-20">Hcp</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.entrant.id}>
                <TableCell className="text-muted-foreground tabular-nums">
                  {row.place}
                </TableCell>
                <TableCell className="text-sm font-medium">
                  {row.entrant.name}
                  {row.entrant.partners?.length ? (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {partnersLabel(row.entrant)}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="tabular-nums">{row.wins}</TableCell>
                <TableCell className="tabular-nums">{row.losses}</TableCell>
                <TableCell className="tabular-nums">{row.points}</TableCell>
                <TableCell className="tabular-nums">{row.ringers}</TableCell>
                <TableCell className="tabular-nums">
                  {row.ringerPct.toFixed(2)}
                </TableCell>
                <TableCell className="tabular-nums">
                  <span
                    className={
                      row.overAverage > 0 ? "text-live" : "text-muted-foreground"
                    }
                  >
                    {row.overAverage > 0 ? "+" : ""}
                    {row.overAverage.toFixed(2)}
                  </span>
                </TableCell>
                {handicap ? (
                  <TableCell className="tabular-nums text-muted-foreground">
                    +{row.handicap}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="text-[11px] leading-5 text-muted-foreground">
        Ringer % is ringers pitched divided by shoes pitched. Over average is
        that figure minus the entering average. Points are the scores as typed;
        the handicap is not added to them.
      </p>
    </div>
  );
}
