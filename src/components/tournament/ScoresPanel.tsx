import { useMemo } from "react";
import { AlertTriangle, CheckCheck } from "lucide-react";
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
import {
  MAX_POINTS,
  gameProblems,
  gameShoes,
  gameShoesFromPlayer,
  isDoubles,
  playerShoes,
  maxPoints,
  scoredGames,
  type Game,
  type GameLine,
  type TournamentClass,
} from "@/lib/tournament";

/** Turn a typed value into a score, or null when the box is empty. */
function readScore(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.floor(value));
}

/**
 * Score entry, one row per game.
 *
 * The two numbers the paper sheet carries are all a game needs: points and
 * ringers for each side. The checker is HSMaster's idea — an impossible sheet
 * (over 50 points, more ringers than shoes) is named before it is signed off.
 *
 * Shoes sit on the game, not on a side. The class setting fills the box in; a
 * class with no shoe limit leaves it open, so the game records what was pitched.
 * In doubles the box shows and takes one player's shoes: all four players throw
 * the same number, so the game keeps double that figure as the team's shoes.
 */
export function ScoresPanel({
  klass,
  onChange,
}: {
  klass: TournamentClass;
  onChange: (next: TournamentClass) => void;
}) {
  const names = useMemo(
    () => new Map(klass.entrants.map((entrant) => [entrant.id, entrant.name])),
    [klass.entrants],
  );
  const doubles = isDoubles(klass);
  const cap = maxPoints(klass);
  const peopleNames = useMemo(() => {
    const map = new Map<number, string>();
    for (const entrant of klass.entrants) {
      map.set(entrant.playerId, entrant.name);
      for (const partner of entrant.partners ?? []) {
        map.set(partner.playerId, partner.name);
      }
    }
    return map;
  }, [klass.entrants]);

  const setScore = (gameId: string, field: keyof Game, raw: string) => {
    onChange({
      ...klass,
      games: klass.games.map((game) =>
        game.id === gameId ? { ...game, [field]: readScore(raw) } : game,
      ),
    });
  };

  const setShoes = (gameId: string, raw: string) => {
    const value = readScore(raw);
    const shoes = gameShoesFromPlayer(
      value && value > 0 ? value : null,
      doubles,
    );
    onChange({
      ...klass,
      games: klass.games.map((game) =>
        game.id === gameId ? { ...game, shoes } : game,
      ),
    });
  };

  /** One side's partners, as ringer lines with nothing typed on them yet. */
  const sideLines = (game: Game, side: "p1" | "p2"): GameLine[] => {
    const stored = side === "p1" ? game.p1Lines : game.p2Lines;
    if (stored && stored.length > 0) return stored;
    const entrant = klass.entrants.find(
      (one) => one.id === (side === "p1" ? game.p1Id : game.p2Id),
    );
    const partners = entrant?.partners ?? [];
    const rows =
      partners.length > 0
        ? partners
        : [{ playerId: entrant?.playerId ?? 0, name: entrant?.name ?? "" }];
    return rows.map((partner) => ({
      playerId: partner.playerId,
      ringers: null,
    }));
  };

  /**
   * Type one partner's ringers. The team's ringers are the sum of its partners,
   * and stay empty until every partner has a figure, so a half-typed game does
   * not count in the standings. Points stay the team's own score.
   */
  const setLine = (
    gameId: string,
    side: "p1" | "p2",
    playerId: number,
    raw: string,
  ) => {
    onChange({
      ...klass,
      games: klass.games.map((game) => {
        if (game.id !== gameId) return game;
        const lines = sideLines(game, side).map((line) =>
          line.playerId === playerId ? { ...line, ringers: readScore(raw) } : line,
        );
        const complete = lines.every((line) => line.ringers !== null);
        const ringers = complete
          ? lines.reduce((total, line) => total + (line.ringers ?? 0), 0)
          : null;
        return side === "p1"
          ? { ...game, p1Lines: lines, p1Ringers: ringers }
          : { ...game, p2Lines: lines, p2Ringers: ringers };
      }),
    });
  };

  const setApproved = (gameId: string, approved: boolean) => {
    onChange({
      ...klass,
      games: klass.games.map((game) =>
        game.id === gameId ? { ...game, approved } : game,
      ),
    });
  };

  const problems = klass.games
    .map((game) => ({
      game,
      problems: gameProblems(game, gameShoes(game, klass), cap),
    }))
    .filter((entry) => entry.problems.length > 0);

  if (klass.games.length === 0) {
    return (
      <div className="border border-dashed border-border/70 px-5 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          No draw yet, so there is nothing to score. Build the draw first.
        </p>
      </div>
    );
  }

  const scored = scoredGames(klass);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">Scores</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {scored} of {klass.games.length} games scored.{" "}
            {klass.shoes === null
              ? "No shoe limit: write in the shoes each game pitched."
              : `${playerShoes(klass.shoes, doubles)} shoes a game.`}{" "}
            {doubles
              ? `A team can score past ${MAX_POINTS} points in doubles; ${cap} is the cap.`
              : `${MAX_POINTS} points to win.`}
          </p>
        </div>
        {scored === klass.games.length ? (
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-live">
            <CheckCheck className="size-3.5" />
            Every game scored
          </span>
        ) : null}
      </div>

      {problems.length > 0 ? (
        <div className="border border-destructive/40 bg-destructive/5 p-3">
          <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-destructive">
            <AlertTriangle className="size-3.5" />
            Check these sheets
          </p>
          <ul className="mt-1.5 space-y-1 text-[13px] text-destructive">
            {problems.slice(0, 6).map((entry) => (
              <li key={entry.game.id}>
                Game {entry.game.round}, court {entry.game.court}:{" "}
                {entry.problems.join("; ")}
              </li>
            ))}
            {problems.length > 6 ? (
              <li>…and {problems.length - 6} more.</li>
            ) : null}
          </ul>
        </div>
      ) : null}

      <div className="overflow-x-auto border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-14">Game</TableHead>
              <TableHead className="w-14">Court</TableHead>
              <TableHead className="w-20">Shoes</TableHead>
              <TableHead>{doubles ? "Team" : "Player"}</TableHead>
              <TableHead className="w-20">Points</TableHead>
              <TableHead className="w-20">Ringers</TableHead>
              <TableHead>Opponent</TableHead>
              <TableHead className="w-20">Points</TableHead>
              <TableHead className="w-20">Ringers</TableHead>
              <TableHead className="w-16">Final</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {klass.games.map((game) => {
              /**
               * One score cell. Points are the team's score, on either sheet. In
               * doubles the ringers are typed for each partner, and a team figure
               * that came from eShoe stays on show until the partners are typed.
               */
              const scoreCell = (side: "p1" | "p2", field: "points" | "ringers") => {
                const points = side === "p1" ? game.p1Points : game.p2Points;
                const ringers = side === "p1" ? game.p1Ringers : game.p2Ringers;
                const split = doubles && field === "ringers";
                const stored =
                  side === "p1" ? game.p1Lines?.length ?? 0 : game.p2Lines?.length ?? 0;

                return (
                  <TableCell className={split ? "align-top" : undefined}>
                    {split ? (
                      <div className="space-y-1">
                        {sideLines(game, side).map((line) => {
                          const who = peopleNames.get(line.playerId) ?? "Partner";
                          return (
                            <Input
                              key={line.playerId}
                              type="number"
                              min={0}
                              inputMode="numeric"
                              value={line.ringers ?? ""}
                              onChange={(event) =>
                                setLine(
                                  game.id,
                                  side,
                                  line.playerId,
                                  event.target.value,
                                )
                              }
                              className="h-7 w-16 tabular-nums"
                              aria-label={`Game ${game.round} ${who} ringers`}
                            />
                          );
                        })}
                        {stored === 0 && ringers !== null ? (
                          <p className="text-[10px] leading-4 text-muted-foreground">
                            eShoe team: {ringers} rgrs
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <Input
                        type="number"
                        min={0}
                        max={field === "points" ? cap : undefined}
                        inputMode="numeric"
                        value={field === "points" ? points ?? "" : ringers ?? ""}
                        onChange={(event) =>
                          setScore(
                            game.id,
                            side === "p1"
                              ? field === "points"
                                ? "p1Points"
                                : "p1Ringers"
                              : field === "points"
                                ? "p2Points"
                                : "p2Ringers",
                            event.target.value,
                          )
                        }
                        className="h-8 w-16 tabular-nums"
                        aria-label={
                          doubles
                            ? `${side === "p1" ? "First" : "Second"} team ${field}`
                            : `${side === "p1" ? "First" : "Second"} player ${field}`
                        }
                      />
                    )}
                  </TableCell>
                );
              };

              return (
                <TableRow key={game.id}>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {game.round}
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {game.court}
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      inputMode="numeric"
                      placeholder="—"
                      value={
                        playerShoes(gameShoes(game, klass), doubles) ?? ""
                      }
                      onChange={(event) => setShoes(game.id, event.target.value)}
                      className="h-8 w-16 tabular-nums"
                      aria-label={`Game ${game.round} shoes pitched`}
                    />
                  </TableCell>
                  <TableCell className="align-top text-sm font-medium">
                    <div>{names.get(game.p1Id) ?? "Removed player"}</div>
                    {doubles ? (
                      <div className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                        {sideLines(game, "p1")
                          .map((line) => peopleNames.get(line.playerId) ?? "Partner")
                          .join(" / ")}
                      </div>
                    ) : null}
                  </TableCell>
                  {scoreCell("p1", "points")}
                  {scoreCell("p1", "ringers")}
                  <TableCell className="align-top text-sm font-medium">
                    <div>{names.get(game.p2Id) ?? "Removed player"}</div>
                    {doubles ? (
                      <div className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                        {sideLines(game, "p2")
                          .map((line) => peopleNames.get(line.playerId) ?? "Partner")
                          .join(" / ")}
                      </div>
                    ) : null}
                  </TableCell>
                  {scoreCell("p2", "points")}
                  {scoreCell("p2", "ringers")}
                  <TableCell>
                    <Checkbox
                      checked={game.approved}
                      onCheckedChange={(checked) =>
                        setApproved(game.id, checked === true)
                      }
                      aria-label={`Game ${game.round} signed off`}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <p className="text-[11px] leading-5 text-muted-foreground">
        {doubles
          ? "Points are the team's score, as eShoe keeps them. Type the ringers for each partner: they add up to the team's ringers, and a game counts in the standings once both teams have points and every partner has a ringer figure."
          : "A score counts in the standings as soon as both players have points and ringers."}{" "}
        Final only marks the sheet as signed off. A shoes box left empty on a
        class with no limit leaves that game out of ringer percentage, because
        the shoes pitched are unknown.
      </p>
    </div>
  );
}
