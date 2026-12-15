import {
  RANK_METHODS,
  classBase,
  classRounds,
  dayLabel,
  gameShoes,
  handicapPoints,
  isDoubles,
  partnersLabel,
  scoredGames,
  standings,
  type Entrant,
  type Game,
  type Standing,
  type TieBreak,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";

/**
 * The paper the desk prints.
 *
 * Three sheets, all in plain black on white because a printer has no slate
 * panels: the lineup a director pins up when entries close, one round robin
 * card per player for the scorekeepers, and the results sheet from the scores.
 *
 * The cards follow HSMaster: a card is one player's schedule, four cards print
 * on a landscape page and the director cuts them apart with scissors, so each
 * card carries the tournament name and the class by itself.
 */
export type PrintJob =
  | { kind: "lineup" }
  | { kind: "cards"; classId: string }
  | { kind: "results"; classId: string | null };

const RULE = "border-black/60";

function where(tournament: Tournament): string {
  return [tournament.city, tournament.state].filter(Boolean).join(", ");
}

function classMeta(klass: TournamentClass): string {
  const doubles = isDoubles(klass);
  const parts = [
    doubles ? "doubles" : "",
    `${klass.entrants.length} ${doubles ? "team" : "player"}${klass.entrants.length === 1 ? "" : "s"}`,
    classRounds(klass) === 2 ? "double round robin" : "round robin",
    `${klass.games.length} game${klass.games.length === 1 ? "" : "s"}`,
    klass.courts?.trim() ? `courts ${klass.courts.trim()}` : "",
    klass.shoes === null ? "no shoe limit" : `${klass.shoes} shoes`,
    klass.handicapPct > 0 ? `${klass.handicapPct}% handicap` : "scratch",
    klass.timeOfPlay?.trim() ? `plays ${klass.timeOfPlay.trim()}` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

function Head({
  tournament,
  title,
  note,
}: {
  tournament: Tournament;
  title: string;
  note?: string;
}) {
  return (
    <header className={`mb-4 border-b ${RULE} pb-2`}>
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">{tournament.name}</h1>
        <span className="text-[13px] uppercase tracking-[0.2em]">{title}</span>
      </div>
      <p className="mt-1 text-[14px]">
        {[
          dayLabel(tournament.date),
          where(tournament),
          tournament.sanctionId ? `Sanction ${tournament.sanctionId}` : "",
          tournament.director ? `Director ${tournament.director}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {note ? <p className="mt-1 text-[14px]">{note}</p> : null}
    </header>
  );
}

/** Every player on the tournament, class by class. */
function LineupSheet({ tournament }: { tournament: Tournament }) {
  const inClasses = tournament.classes.reduce(
    (total, klass) => total + klass.entrants.length,
    0,
  );
  return (
    <div>
      <Head
        tournament={tournament}
        title="Tournament lineup"
        note={`${inClasses} player${inClasses === 1 ? "" : "s"} in ${tournament.classes.length} class${tournament.classes.length === 1 ? "" : "es"}${
          tournament.entries.length > 0
            ? ` · ${tournament.entries.length} not yet in a class`
            : ""
        }`}
      />

      {tournament.classes.map((klass) => (
        <section key={klass.id} className="mb-5 break-inside-avoid">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">
              Class {klass.name}
              {klass.className && klass.className !== klass.name
                ? ` — ${klass.className}`
                : ""}
            </h2>
            <span className="text-[13px] uppercase tracking-[0.14em]">
              {klass.entrants.length} players
            </span>
          </div>
          <p className="text-[14px]">{classMeta(klass)}</p>

          {klass.entrants.length === 0 ? (
            <p className="mt-2 text-[14px] italic">No players in this class.</p>
          ) : (
            <table className="mt-2 w-full border-collapse text-[17px]">
              <thead>
                <tr className={`border-y ${RULE} text-left uppercase tracking-[0.1em]`}>
                  <th className="w-[64px] py-2 pr-2">Seed</th>
                  <th className="py-2 pr-2">{isDoubles(klass) ? "Team" : "Player"}</th>
                  <th className="py-2 pr-2">Division</th>
                  <th className="w-[76px] py-2 pr-2">eShoe</th>
                  <th className="w-[100px] py-2 pr-2 text-right">Entry %</th>
                  <th className="w-[60px] py-2 text-center">Paid</th>
                </tr>
              </thead>
              <tbody>
                {klass.entrants.map((entrant) => (
                  <tr key={entrant.id} className={`border-b ${RULE}`}>
                    <td className="py-2.5 pr-2 tabular-nums">{entrant.seed}</td>
                    <td className="py-2.5 pr-2 font-medium">
                      {entrant.name}
                      {entrant.partners?.length ? (
                        <span className="block text-[12px] font-normal">
                          {partnersLabel(entrant)}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-2">{entrant.division || "—"}</td>
                    <td className="py-2.5 pr-2 tabular-nums">{entrant.playerId}</td>
                    <td className="py-2.5 pr-2 text-right tabular-nums">
                      {entrant.entryPct.toFixed(2)}
                    </td>
                    <td className="py-2.5 text-center">{entrant.paid ? "✓" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}

      {tournament.entries.length > 0 ? (
        <section className={tournament.classes.length > 0 ? `border-t ${RULE} pt-3` : ""}>
          <h2 className="text-lg font-semibold">Not in a class yet</h2>
          <ul className="mt-1 grid grid-cols-2 gap-x-6 text-[15px]">
            {tournament.entries.map((entrant) => (
              <li key={entrant.id} className="flex justify-between gap-3 py-0.5">
                <span>{entrant.name}</span>
                <span className="tabular-nums">{entrant.entryPct.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Every game one player plays, in the order it comes. */
function gamesFor(klass: TournamentClass, entrantId: string): Game[] {
  return klass.games
    .filter((game) => game.p1Id === entrantId || game.p2Id === entrantId)
    .sort((a, b) => a.round - b.round || a.court - b.court);
}

/**
 * One player's round robin card: the games they play, the court, the opponent
 * and a box for the score and the ringers. Blank boxes because the card goes
 * to the scorekeeper before play.
 */
function PlayerCard({
  tournament,
  klass,
  entrant,
}: {
  tournament: Tournament;
  klass: TournamentClass;
  entrant: Entrant;
}) {
  const handicap = handicapPoints(entrant.entryPct, classBase(klass), klass.handicapPct);
  const games = gamesFor(klass, entrant.id);
  const doubles = isDoubles(klass);
  // Doubles adds a ringer column for each partner, leaving less room for the
  // opponent's name. The columns keep the cards the same size on every sheet.
  const columns = doubles
    ? "34px 26px minmax(0, 1fr) 64px 64px 58px 58px 38px"
    : "34px 26px minmax(0, 1fr) 66px 66px 62px 38px";
  const cellText =
    games.length > 12
      ? "text-[10px]"
      : games.length > 8
        ? "text-[12px]"
        : "text-[16px]";
  const headerText = doubles
    ? games.length > 8
      ? "text-[8px]"
      : "text-[10px]"
    : games.length > 8
      ? "text-[9px]"
      : "text-[11px]";
  const scoreCell = (key: string) => (
    <div key={key} className="flex items-center px-1 py-0.5">
      <span className={`block h-full max-h-12 w-full border ${RULE}`} />
    </div>
  );

  return (
    <div className={`print-card card-half border-2 ${RULE}`}>
      <div
        className={`flex items-baseline justify-between gap-2 border-b ${RULE} px-2.5 py-1 text-[12px] uppercase tracking-[0.12em]`}
      >
        <span className="truncate font-semibold">{tournament.name}</span>
        <span className="shrink-0">Class {klass.name}</span>
      </div>

      <div className="flex items-end justify-between gap-2 px-2.5 pb-1 pt-1.5">
        <p className="min-w-0 flex-1 text-[19px] font-semibold leading-tight">
          <span className="block truncate">{entrant.name}</span>
          {entrant.partners?.length ? (
            <span className="block truncate text-[12px] font-normal leading-tight">
              {entrant.partners
                .map(
                  (partner, index) =>
                    `${index === 0 ? "A" : "B"} ${partner.name}`,
                )
                .join(" / ")}
            </span>
          ) : null}
        </p>
        <p className="flex shrink-0 gap-2 text-[12px] tabular-nums">
          <span>#{entrant.seed}</span>
          <span>{entrant.entryPct.toFixed(2)}%</span>
          <span>{handicap > 0 ? `Hcp +${handicap}` : "Scratch"}</span>
        </p>
      </div>

      {games.length === 0 ? (
        <p className="flex-1 px-2.5 py-3 text-[13px] italic">
          No games yet: build the draw.
        </p>
      ) : (
        <div className={`flex min-h-0 flex-1 flex-col ${cellText}`}>
          <div
            className={`grid border-y ${RULE} leading-[1.1] uppercase tracking-[0.04em] ${headerText}`}
            style={{ gridTemplateColumns: columns }}
          >
            <div className="py-1 pl-2.5 pr-1">Gm</div>
            <div className="py-1 pr-1">Ct</div>
            <div className="py-1 pr-1">Opponent</div>
            <div className="px-1 py-1 text-center">My score</div>
            <div className="px-1 py-1 text-center">Opp score</div>
            {doubles ? (
              <>
                <div className="px-1 py-1 text-center">
                  Ringers
                  <span className="block">A</span>
                </div>
                <div className="px-1 py-1 text-center">
                  Ringers
                  <span className="block">B</span>
                </div>
              </>
            ) : (
              <div className="px-1 py-1 text-center">Ringers</div>
            )}
            <div className="py-1 pr-1 text-center">Won</div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {games.map((game) => {
              const theirsId = game.p1Id === entrant.id ? game.p2Id : game.p1Id;
              const opponent = klass.entrants.find((entry) => entry.id === theirsId);
              return (
                <div
                  key={game.id}
                  className={`grid min-h-0 flex-1 items-stretch border-b ${RULE}`}
                  style={{ gridTemplateColumns: columns }}
                >
                  <div className="flex items-center py-0.5 pl-2.5 pr-1 tabular-nums">
                    {game.round}
                  </div>
                  <div className="flex items-center py-0.5 pr-1 tabular-nums">
                    {game.court}
                  </div>
                  <div className="flex min-w-0 items-center py-0.5 pr-1 font-medium">
                    <span className="truncate">
                      {opponent?.name ?? "—"}
                      {opponent ? (
                        <span className="ml-1 text-[10px] font-normal tabular-nums">
                          #{opponent.seed}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  {scoreCell("my")}
                  {scoreCell("opp")}
                  {doubles ? (
                    <>
                      {scoreCell("ra")}
                      {scoreCell("rb")}
                    </>
                  ) : (
                    scoreCell("r")
                  )}
                  <div className="flex items-center justify-center py-0.5 pr-1">
                    <span className="text-[17px] leading-none">☐</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div
        className={`mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t ${RULE} px-2.5 py-1 text-[11px] uppercase tracking-[0.1em]`}
      >
        <span>
          {dayLabel(tournament.date)}
          {where(tournament) ? ` · ${where(tournament)}` : ""}
        </span>
        <span>
          {klass.shoes === null ? "Shoes: ____" : `${klass.shoes} shoes`}
        </span>
        <span>Won ____ Lost ____</span>
      </div>
    </div>
  );
}

function CardsSheet({
  tournament,
  klass,
}: {
  tournament: Tournament;
  klass: TournamentClass;
}) {
  const cards = [...klass.entrants].sort((a, b) => a.seed - b.seed);
  const pages: Entrant[][] = [];
  for (let index = 0; index < cards.length; index += 4) {
    pages.push(cards.slice(index, index + 4));
  }

  return (
    <div className="print-cards">
      {cards.length === 0 ? (
        <p className="text-[11px] italic">No players in this class, so there are no cards.</p>
      ) : (
        pages.map((page, index) => (
          <div key={page[0]?.id ?? index} className="card-page">
            {page.map((entrant) => (
              <PlayerCard
                key={entrant.id}
                tournament={tournament}
                klass={klass}
                entrant={entrant}
              />
            ))}
            {Array.from({ length: 4 - page.length }).map((_, empty) => (
              <div key={`empty-${empty}`} className="card-half" aria-hidden />
            ))}
          </div>
        ))
      )}
    </div>
  );
}

/** One game as one player sees it: their points first, then the opponent's. */
type PlayerLine = {
  game: Game;
  opponent: Entrant | undefined;
  mine: number | null;
  theirs: number | null;
  ringers: number | null;
  shoes: number | null;
  /** Ringers per shoe in this game, as a percentage. */
  pct: number | null;
  /** Doubles: each partner's own ringers, shoes and % in this game, as A and B. */
  partners: Array<{
    label: string;
    ringers: number | null;
    shoes: number | null;
    pct: number | null;
  }>;
};

/** W, L or T for one game line, or blank when the game has no score. */
function resultLetter(mine: number | null, theirs: number | null): string {
  if (mine === null || theirs === null) return "";
  if (mine > theirs) return "W";
  if (mine < theirs) return "L";
  return "T";
}

/** The A and B player's totals across a team's games. */
function partnerTotals(lines: PlayerLine[]) {
  const labels = lines[0]?.partners.map((partner) => partner.label) ?? ["A", "B"];
  return labels.map((label, index) => {
    let ringers = 0;
    let shoes = 0;
    for (const line of lines) {
      const partner = line.partners[index];
      if (!partner || partner.ringers === null || !partner.shoes) continue;
      ringers += partner.ringers;
      shoes += partner.shoes;
    }
    return {
      label,
      ringers,
      shoes,
      pct: shoes > 0 ? (ringers / shoes) * 100 : null,
    };
  });
}

function playerLines(klass: TournamentClass, entrant: Entrant): PlayerLine[] {
  return gamesFor(klass, entrant.id).map((game) => {
    const first = game.p1Id === entrant.id;
    const opponent = klass.entrants.find(
      (entry) => entry.id === (first ? game.p2Id : game.p1Id),
    );
    const mine = first ? game.p1Points : game.p2Points;
    const theirs = first ? game.p2Points : game.p1Points;
    const ringers = first ? game.p1Ringers : game.p2Ringers;
    const shoes = gameShoes(game, klass);
    const sideLines = (first ? game.p1Lines : game.p2Lines) ?? [];
    const people = entrant.partners ?? [];
    // A partner's percentage divides by the shoes that partner threw: the
    // team's shoes shared between the two of them, never the team's whole figure.
    const each = shoes ? Math.round(shoes / 2) : null;
    const partners = [0, 1].map((index) => {
      const person = people[index];
      const ringers = person
        ? (sideLines.find((one) => one.playerId === person.playerId)
            ?.ringers ?? null)
        : null;
      return {
        label: index === 0 ? "A" : "B",
        ringers,
        shoes: ringers !== null ? each : null,
        pct: ringers !== null && each ? (ringers / each) * 100 : null,
      };
    });

    return {
      game,
      opponent,
      mine,
      theirs,
      ringers,
      shoes,
      pct: ringers !== null && shoes ? (ringers / shoes) * 100 : null,
      partners,
    };
  });
}

/**
 * Wins against the players on the same record, the HSMaster `H1H` column.
 * Only a tie can be broken this way, so a player alone on their record shows 0.
 */
function headToHeadWins(
  klass: TournamentClass,
  rows: Standing[],
): Map<string, number> {
  const byId = new Map(rows.map((row) => [row.entrant.id, row]));
  const counts = new Map(rows.map((row) => [row.entrant.id, 0]));

  for (const game of klass.games) {
    const first = byId.get(game.p1Id);
    const second = byId.get(game.p2Id);
    if (!first || !second) continue;
    if (first.wins !== second.wins || first.losses !== second.losses) continue;
    if (
      game.p1Points === null ||
      game.p1Ringers === null ||
      game.p2Points === null ||
      game.p2Ringers === null
    ) {
      continue;
    }

    // The typed scores are final: the handicap is already in them.
    const firstTotal = game.p1Points;
    const secondTotal = game.p2Points;
    const winner =
      firstTotal > secondTotal
        ? first.entrant.id
        : firstTotal < secondTotal
          ? second.entrant.id
          : null;
    if (winner) counts.set(winner, (counts.get(winner) ?? 0) + 1);
  }

  return counts;
}

/** The tie-break order, in HSMaster's short form: `W/L- Rgr%- H2H- OvAvg`. */
const TIE_BREAK_LABELS: Record<TieBreak, string> = {
  headToHead: "H2H",
  overAverage: "OvAvg",
  points: "Pts",
  ringerPercent: "Rgr%",
  seed: "Seed",
  entryAvg: "EntryAvg",
};

function rankLabel(klass: TournamentClass): string {
  const method =
    RANK_METHODS.find((entry) => entry.id === klass.rankMethod) ?? RANK_METHODS[0];
  return ["W/L", ...method.tieBreaks.map((rule) => TIE_BREAK_LABELS[rule])].join("-");
}

/** The short date HSMaster prints beside the sanction id: `9/17/24`. */
function shortDate(date: string): string {
  if (!date) return "";
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return `${parsed.getMonth() + 1}/${parsed.getDate()}/${String(
    parsed.getFullYear(),
  ).slice(2)}`;
}

function classLabel(klass: TournamentClass): string {
  return `Class ${klass.name}${
    klass.className && klass.className !== klass.name ? ` — ${klass.className}` : ""
  }`;
}
/** One class's results, read from the scores. */
function ClassResults({
  tournament,
  klass,
  classSheet,
}: {
  tournament: Tournament;
  klass: TournamentClass;
  /**
   * The class sheet has HSMaster's head and each player's games under the
   * standings. The tournament sheet keeps to the standings for every class.
   */
  classSheet: boolean;
}) {
  const rows = standings(klass);
  const scored = scoredGames(klass);
  const headToHead = headToHeadWins(klass, rows);
  const anyTies = rows.some((row) => row.ties > 0);
  const playDate = klass.playDate?.trim() || tournament.date;

  return (
    <section className="print-card mb-6">
      {classSheet ? (
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-[18px] font-bold leading-tight">
              {tournament.name}
              <span className="ml-2 font-normal">
                {klass.className && klass.className !== klass.name
                  ? klass.className
                  : classLabel(klass)}
              </span>
            </p>
            <p className="shrink-0 text-[14px] tabular-nums">
              {tournament.sanctionId ? (
                <span className="mr-3">{tournament.sanctionId}</span>
              ) : null}
              {shortDate(playDate)}
            </p>
          </div>
          <p className="text-[13px]">
            (Rank: {rankLabel(klass)})
            <span className="ml-3 text-[12px] uppercase tracking-[0.1em]">
              {scored} of {klass.games.length} games scored
            </span>
          </p>
        </div>
      ) : (
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">{classLabel(klass)}</h2>
          <span className="text-[13px] uppercase tracking-[0.14em]">
            {scored} of {klass.games.length} games scored
          </span>
        </div>
      )}
      {classSheet ? null : <p className="text-[14px]">{classMeta(klass)}</p>}

      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] italic">No players in this class.</p>
      ) : (
        <>
          <table className="mt-2 w-full border-collapse text-[16px] leading-tight [&_thead_th]:whitespace-nowrap">
            <thead>
              <tr className={`border-b ${RULE} text-left`}>
                <th className="w-[36px] pb-1.5 pr-1 font-normal">Pos</th>
                <th className="pb-1.5 pr-1 font-normal">Name</th>
                <th className="w-[60px] pb-1.5 pr-1 text-right font-normal">Entry%</th>
                <th className="w-[36px] pb-1.5 pr-1 text-right font-normal">Hcp</th>
                <th className="w-[36px] pb-1.5 pr-1 text-right font-normal">Won</th>
                <th className="w-[36px] pb-1.5 pr-1 text-right font-normal">Lost</th>
                {anyTies ? (
                  <th className="w-[32px] pb-1.5 pr-1 text-right font-normal">Tie</th>
                ) : null}
                <th className="w-[40px] pb-1.5 pr-1 text-right font-normal">Pts</th>
                <th className="w-[44px] pb-1.5 pr-1 text-right font-normal">Pgrs</th>
                <th className="w-[40px] pb-1.5 pr-1 text-right font-normal">H1H</th>
                <th className="w-[52px] pb-1.5 pr-1 text-right font-normal">Ov%+</th>
                <th className="w-[40px] pb-1.5 pr-1 text-right font-normal">Sh</th>
                <th className="w-[44px] pb-1.5 pr-1 text-right font-normal">R%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.entrant.id}>
                  <td className="py-1.5 pr-1 tabular-nums">{row.place}</td>
                  <td className="py-1.5 pr-1 font-medium">
                    {row.entrant.name}
                    {row.entrant.partners?.length ? (
                      <span className="block text-[12px] font-normal">
                        {partnersLabel(row.entrant)}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {row.entrant.entryPct.toFixed(2)}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {row.handicap}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">{row.wins}</td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">{row.losses}</td>
                  {anyTies ? (
                    <td className="py-1.5 pr-1 text-right tabular-nums">{row.ties}</td>
                  ) : null}
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {row.points}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">{row.ringers}</td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {headToHead.get(row.entrant.id) ?? 0}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {row.overAverage.toFixed(2)}
                  </td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">{row.shoes}</td>
                  <td className="py-1.5 pr-1 text-right tabular-nums">
                    {row.ringerPct.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Each player's games, as HSMaster prints them: a block per
              player, two across, with a totals line under the games. The
              tournament sheet keeps to the standings for every class. */}
          {classSheet ? (
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
              {rows.map((row) => {
                const lines = playerLines(klass, row.entrant);
                const totals = partnerTotals(lines);
                const doubles = isDoubles(klass);
                return (
                  <div key={row.entrant.id} className="break-inside-avoid">
                    <p className="text-[15px] font-semibold">
                      {row.place}. {row.entrant.name}
                      {row.entrant.partners?.length ? (
                        <span className="ml-1 text-[11px] font-normal">
                          {row.entrant.partners
                            .map(
                              (partner, index) =>
                                `${index === 0 ? "A" : "B"} ${partner.name}`,
                            )
                            .join(" / ")}
                        </span>
                      ) : null}
                      <span className="ml-2 font-normal tabular-nums">
                        {row.wins}-{row.losses}
                        {row.ties > 0 ? `-${row.ties}` : ""}
                      </span>
                    </p>
                    {lines.length === 0 ? (
                      <p className="ml-4 text-[11px] italic">No games.</p>
                    ) : (
                      <table
                        className={`w-full table-fixed border-collapse leading-tight ${
                          doubles
                            ? "text-[14px] [&_thead_th]:whitespace-nowrap [&_thead_th]:text-[11px]"
                            : "text-[15px]"
                        }`}
                      >
                        <colgroup>
                          {doubles ? (
                            <>
                              <col style={{ width: "16pt" }} />
                              <col />
                              <col style={{ width: "19pt" }} />
                              <col style={{ width: "26pt" }} />
                              <col style={{ width: "19pt" }} />
                              <col style={{ width: "19pt" }} />
                              <col style={{ width: "19pt" }} />
                              <col style={{ width: "22pt" }} />
                              <col style={{ width: "30pt" }} />
                              <col style={{ width: "30pt" }} />
                            </>
                          ) : (
                            <>
                              <col />
                              <col style={{ width: "44pt" }} />
                              <col style={{ width: "24pt" }} />
                              <col style={{ width: "25pt" }} />
                              <col style={{ width: "36pt" }} />
                            </>
                          )}
                        </colgroup>
                        <thead>
                          <tr className={`border-b ${RULE} text-left`}>
                            {doubles ? (
                              <>
                                <th className="pb-1 pr-1 font-normal">Crt</th>
                                <th className="pb-1 pr-1 font-normal">
                                  Opponent
                                </th>
                                <th className="pb-1 pr-1 text-center font-normal">
                                  W/L
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  Score
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  Opp
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  R A
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  R B
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  Sh
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  % A
                                </th>
                                <th className="pb-1 pr-1 text-right font-normal">
                                  % B
                                </th>
                              </>
                            ) : (
                              <>
                                <th className="pb-0.5 pl-4 pr-1 font-normal">
                                  Opponent
                                </th>
                                <th className="pb-0.5 pr-1 text-right font-normal">
                                  Score
                                </th>
                                <th className="pb-0.5 pr-1 text-right font-normal">
                                  R
                                </th>
                                <th className="pb-0.5 pr-1 text-right font-normal">
                                  Sh
                                </th>
                                <th className="pb-0.5 pr-1 text-right font-normal">
                                  %
                                </th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {lines.map((line) => (
                            <tr key={line.game.id}>
                              {doubles ? (
                                <>
                                  <td className="py-1.5 pr-1 tabular-nums">
                                    {line.game.court}
                                  </td>
                                  <td className="truncate py-1.5 pr-1">
                                    {line.opponent?.name ?? "—"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-center">
                                    {resultLetter(line.mine, line.theirs)}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.mine ?? "–"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.theirs ?? "–"}
                                  </td>
                                  {line.partners.map((partner) => (
                                    <td
                                      key={`r-${partner.label}`}
                                      className="py-1.5 pr-1 text-right tabular-nums"
                                    >
                                      {partner.ringers ?? "–"}
                                    </td>
                                  ))}
                                  {/* Both partners throw the same shoes, so one
                                      Sh column covers A and B. */}
                                  {line.partners.slice(0, 1).map((partner) => (
                                    <td
                                      key={`s-${partner.label}`}
                                      className="py-1.5 pr-1 text-right tabular-nums"
                                    >
                                      {partner.shoes ?? "–"}
                                    </td>
                                  ))}
                                  {line.partners.map((partner) => (
                                    <td
                                      key={`p-${partner.label}`}
                                      className="py-1.5 pr-1 text-right tabular-nums"
                                    >
                                      {partner.pct === null
                                        ? "–"
                                        : partner.pct.toFixed(2)}
                                    </td>
                                  ))}
                                </>
                              ) : (
                                <>
                                  <td className="truncate py-1.5 pl-4 pr-1">
                                    {line.opponent?.name ?? "—"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.mine ?? "–"}/{line.theirs ?? "–"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.ringers ?? "–"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.shoes ?? "–"}
                                  </td>
                                  <td className="py-1.5 pr-1 text-right tabular-nums">
                                    {line.pct === null
                                      ? "–"
                                      : line.pct.toFixed(2)}
                                  </td>
                                </>
                              )}
                            </tr>
                          ))}
                          <tr className={`border-t ${RULE} font-semibold`}>
                            {doubles ? (
                              <>
                                <td className="py-1" />
                                <td className="py-1 pr-1">Total</td>
                                <td />
                                <td className="py-1 pr-1 text-right tabular-nums">
                                  {row.points}
                                </td>
                                <td />
                                {totals.map((total) => (
                                  <td
                                    key={`tr-${total.label}`}
                                    className="py-1 pr-1 text-right tabular-nums"
                                  >
                                    {total.ringers}
                                  </td>
                                ))}
                                {totals.slice(0, 1).map((total) => (
                                  <td
                                    key={`ts-${total.label}`}
                                    className="py-1 pr-1 text-right tabular-nums"
                                  >
                                    {total.shoes}
                                  </td>
                                ))}
                                {totals.map((total) => (
                                  <td
                                    key={`tp-${total.label}`}
                                    className="py-1 pr-1 text-right tabular-nums"
                                  >
                                    {total.pct === null
                                      ? "–"
                                      : total.pct.toFixed(2)}
                                  </td>
                                ))}
                              </>
                            ) : (
                              <>
                                <td className="py-1 pl-4" />
                                <td className="py-1 pr-1 text-right tabular-nums">
                                  {row.points}
                                </td>
                                <td className="py-1 pr-1 text-right tabular-nums">
                                  {row.ringers}
                                </td>
                                <td className="py-1 pr-1 text-right tabular-nums">
                                  {row.shoes}
                                </td>
                                <td className="py-1 pr-1 text-right tabular-nums">
                                  {row.ringerPct.toFixed(2)}
                                </td>
                              </>
                            )}
                          </tr>
                        </tbody>
                      </table>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function ResultsSheet({
  tournament,
  classId,
}: {
  tournament: Tournament;
  classId: string | null;
}) {
  const classes = classId
    ? tournament.classes.filter((klass) => klass.id === classId)
    : tournament.classes;
  return (
    <div>
      {/* A class sheet carries its own head, as HSMaster prints it. */}
      {classId === null ? (
        <Head
          tournament={tournament}
          title="Tournament results"
          note={`${tournament.classes.length} class${tournament.classes.length === 1 ? "" : "es"}`}
        />
      ) : null}
      {classes.length === 0 ? (
        <p className="text-[11px] italic">There is nothing to print yet.</p>
      ) : (
        classes.map((klass) => (
          <ClassResults
            key={klass.id}
            tournament={tournament}
            klass={klass}
            classSheet={classId !== null}
          />
        ))
      )}
    </div>
  );
}

/** The sheet to print for one job. */
export function PrintSheets({
  job,
  tournament,
}: {
  job: PrintJob;
  tournament: Tournament;
}) {
  if (job.kind === "lineup") return <LineupSheet tournament={tournament} />;

  const klass = tournament.classes.find((entry) => entry.id === job.classId);
  if (!klass) return <ResultsSheet tournament={tournament} classId={null} />;
  if (job.kind === "cards") {
    return <CardsSheet tournament={tournament} klass={klass} />;
  }
  return <ResultsSheet tournament={tournament} classId={job.classId} />;
}
