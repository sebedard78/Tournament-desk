/**
 * The tournament director: data, draw, scores and standings.
 *
 * This is the local half of a replacement for NHPA's HSMaster, the Windows
 * program that runs a horseshoe tournament on paper and posts the totals to
 * eShoe. HSMaster kept a full player file in an Access database. This build
 * keeps none of that: a player is an eShoe id and a name taken live from eShoe
 * when the director enters them, plus the entry average the class needs.
 */

/** A tie-break rule, in the order HSMaster offered them. */
export type TieBreak =
  | "headToHead"
  | "overAverage"
  | "points"
  | "ringerPercent"
  | "seed"
  | "entryAvg";

export type RankMethod = {
  id: string;
  label: string;
  /** Applied after `Won` descending and `Loss` ascending, which never change. */
  tieBreaks: TieBreak[];
};

/**
 * The seven orders recovered from HSMaster's SQL, all of which start
 * `Won DESC, Loss ASC`. Labels are written for a director, not a programmer.
 */
export const RANK_METHODS: RankMethod[] = [
  {
    id: "h2h-overavg",
    label: "Head to head, then % over average",
    tieBreaks: ["headToHead", "overAverage", "points", "ringerPercent", "seed"],
  },
  {
    id: "h2h-ringer",
    label: "Head to head, then ringer %",
    tieBreaks: ["headToHead", "ringerPercent", "overAverage", "points"],
  },
  {
    id: "overavg-h2h",
    label: "% over average, then head to head",
    tieBreaks: ["overAverage", "headToHead", "points"],
  },
  {
    id: "overavg-ringer",
    label: "% over average, then ringer %",
    tieBreaks: ["overAverage", "ringerPercent", "points"],
  },
  {
    id: "points-h2h",
    label: "Points, then head to head",
    tieBreaks: ["points", "headToHead", "overAverage"],
  },
  {
    id: "ringer-h2h",
    label: "Ringer %, then head to head",
    tieBreaks: ["ringerPercent", "headToHead", "overAverage"],
  },
  {
    id: "ringer-points",
    label: "Ringer %, then points",
    tieBreaks: ["ringerPercent", "headToHead", "points"],
  },
];

export const DEFAULT_RANK_METHOD = RANK_METHODS[0].id;

/** One member of a doubles team. */
export type TeamPlayer = {
  /** eShoe's player id, the same id a singles entry keeps. */
  playerId: number;
  name: string;
  entryPct: number;
  /** eShoe division, as the player card gave it. */
  division?: string;
};

/** One player in one class. Nothing here comes from a stored profile. */
export type Entrant = {
  id: string;
  /** eShoe's player id — the only identity this app keeps. */
  playerId: number;
  /** "Chuck Smith", as eShoe gave it at entry time, or a team name. */
  name: string;
  /** eShoe division at entry time, e.g. "Elder Men". Blank when unknown. */
  division: string;
  /** Entering ringer percentage, editable by the director. */
  entryPct: number;
  seed: number;
  paid: boolean;
  /** Doubles only: the two partners, highest average first. */
  partners?: TeamPlayer[];
};

/**
 * One partner's ringers in a doubles game.
 *
 * Points are the team's, as eShoe keeps them, so only ringers are split: each
 * partner's ringers add up to the team's ringers.
 */
export type GameLine = {
  playerId: number;
  ringers: number | null;
};

/** One head-to-head game. A null score means "not played yet". */
export type Game = {
  id: string;
  /** Round number, which is also eShoe's game number. */
  round: number;
  court: number;
  p1Id: string;
  p2Id: string;
  p1Points: number | null;
  p1Ringers: number | null;
  p2Points: number | null;
  p2Ringers: number | null;
  /**
   * Doubles: each partner's own ringers, as eShoe prints them. The side's
   * ringers above are their sum, and its points are the team's score.
   */
  p1Lines?: GameLine[];
  p2Lines?: GameLine[];
  /**
   * Shoes pitched in this game. Null takes the class's setting, and stays null
   * when the class has none: an unlimited-shoe game records what was pitched.
   */
  shoes: number | null;
  /** Signed off by the scorekeeper. */
  approved: boolean;
};

export type TournamentClass = {
  id: string;
  /** Short code the director uses on paper: "A", "B", "30 FT". */
  name: string;
  /**
   * The longer name eShoe keeps beside the code. Blank uses the code.
   */
  className?: string;
  /** Time of play, `HH:MM`. Blank keeps eShoe's. */
  timeOfPlay?: string;
  /** The date the class plays, `YYYY-MM-DD`. Blank uses the tournament date. */
  playDate?: string;
  /** `doubles` makes every entry a team of two players. Missing is singles. */
  format?: "singles" | "doubles";
  /** 1 round robin, 2 single elimination, 3 double elimination. */
  pairing?: number;
  /** Points a game ends at when `shoes` is null. 50 by default. */
  endAtPoints?: number;
  /** Courts eShoe should use: `1-4` or `1,2,3`. Blank keeps eShoe's. */
  courts?: string;
  /** eShoe division: `NN` any, `AM` men, `EM` elder men, and so on. */
  division?: string;
  /** Handicap percentage of the gap to the class's best entering average. */
  handicapPct: number;
  /**
   * Shoes per game, 40 by convention. Null means the class has no shoe limit:
   * score entry then leaves a shoes box open on each game, and eShoe is told
   * the game ends on points instead.
   */
  shoes: number | null;
  rankMethod: string;
  /**
   * How many times the round robin is played: 1 single, 2 double. A small
   * class plays a double round robin, so every pair meets twice. Missing means
   * one, which is how a book written before this setting reads.
   */
  rounds?: number;
  entrants: Entrant[];
  games: Game[];
};

/** Payout rounding: to the nearest $10, nearest $5, or no rounding. */
export type PayoutRound = 0 | 5 | 10;

/** One expense line in the tournament's itemized expenses. */
export type ExpenseItem = {
  id: string;
  /** What the money went to, for example "Hall rent". */
  label: string;
  /** Dollars. */
  amount: number;
};

/** The payout calculator's settings, kept with the tournament. */
export type PayoutSettings = {
  /** Adult entry fee, dollars per person. */
  entryFee: number;
  /** Junior or cadet entry fee, dollars per person. */
  juniorFee: number;
  /** Taken from each person's entry fee before payouts, dollars per entry. */
  userFee: number;
  /** Money from a sponsor for the whole tournament, dollars. */
  sponsor: number;
  /** Total expenses for the whole tournament, the sum of the items, dollars. */
  expenses: number;
  /** Itemized expenses for the whole tournament, taken from entry money. */
  expenseItems?: ExpenseItem[];
  /** Round each place's payout to this many dollars. 0 keeps the cents. */
  roundTo: PayoutRound;
  /**
   * Percent of the class pot for 1st and 2nd when 3 places pay. 3rd place
   * gets the entry fee back instead of a percent.
   */
  threePlaces: [number, number];
  /** Percent of the class pot for 1st and 2nd when 2 places pay. */
  twoPlaces: [number, number];
};

export type Tournament = {
  id: string;
  name: string;
  /** NHPA sanction id, `NN-YY-NNN`. */
  sanctionId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  city: string;
  state: string;
  director: string;
  /** eShoe event id, needed only to post results. */
  eshoeEventId: string;
  /** eShoe posting token, stored with the tournament. */
  eshoeToken: string;
  /**
   * The waiting list: players entered in the tournament but not yet sorted
   * into a class. The director enters everyone here first.
   */
  entries: Entrant[];
  classes: TournamentClass[];
  /** Payout calculator: fees and payout split. Missing uses the defaults. */
  payout?: PayoutSettings;
  /**
   * Entries are fixed. A refresh from eShoe then brings only scores, and the
   * players, divisions and paid marks stay as the director has them here.
   */
  locked: boolean;
  createdAt: number;
  updatedAt: number;
};

/** 50 points wins a 40-shoe game; the cap is the one hard score rule. */
export const MAX_POINTS = 50;

/** Doubles teams pass 50 points in a game, so they get a higher cap. */
export const MAX_DOUBLES_POINTS = 100;

/** Whether a class plays doubles: every entry is a team of two partners. */
export function isDoubles(klass: TournamentClass): boolean {
  return klass.format === "doubles";
}

/** The points a side cannot pass: 50 in singles, 100 in doubles. */
export function maxPoints(klass: TournamentClass): number {
  return isDoubles(klass) ? MAX_DOUBLES_POINTS : MAX_POINTS;
}

/** A doubles team's entering average: its two partners' averages averaged. */
export function teamEntryPct(partners: TeamPlayer[]): number {
  if (partners.length === 0) return 0;
  const total = partners.reduce((sum, player) => sum + player.entryPct, 0);
  return Math.round((total / partners.length) * 100) / 100;
}

/** One doubles team as a class entry, the higher average listed first. */
export function teamEntrant(input: {
  name: string;
  partners: TeamPlayer[];
  division?: string;
  paid?: boolean;
  seed?: number;
}): Entrant {
  const partners = [...input.partners].sort(
    (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
  );
  const partnerDivisions = [
    ...new Set(
      partners
        .map((player) => player.division?.trim() ?? "")
        .filter(Boolean),
    ),
  ];
  return {
    id: newId(),
    playerId: partners[0]?.playerId ?? 0,
    name: input.name.trim(),
    division: input.division?.trim() || partnerDivisions.join(" / "),
    entryPct: teamEntryPct(partners),
    seed: input.seed ?? 0,
    paid: input.paid ?? false,
    partners,
  };
}

/** The partners of a doubles team, "Gegg / Steinke". Empty in singles. */
export function partnersLabel(entrant: Entrant): string {
  return (entrant.partners ?? []).map((player) => player.name).join(" / ");
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyClass(name: string): TournamentClass {
  return {
    id: newId(),
    name,
    handicapPct: 0,
    shoes: 40,
    rankMethod: DEFAULT_RANK_METHOD,
    entrants: [],
    games: [],
  };
}

/**
 * Every player in the tournament: the waiting list first, then each class in
 * the order the setup tab shows them.
 */
export function enteredPlayers(tournament: Tournament): Entrant[] {
  return [
    ...tournament.entries,
    ...tournament.classes.flatMap((klass) => klass.entrants),
  ];
}

/** One class with a player taken out, and their games with them. */
function withoutEntrant(
  klass: TournamentClass,
  entrantId: string,
): TournamentClass {
  return {
    ...klass,
    entrants: klass.entrants
      .filter((entrant) => entrant.id !== entrantId)
      // Seeds are positions, so the class is numbered again from one.
      .map((entrant, index) => ({ ...entrant, seed: index + 1 })),
    games: klass.games.filter(
      (game) => game.p1Id !== entrantId && game.p2Id !== entrantId,
    ),
  };
}

/**
 * Put one player in a class, or back on the waiting list when `classId` is
 * null. A player is only ever in one place, so the move clears the old one.
 */
export function placeEntrant(
  tournament: Tournament,
  entrantId: string,
  classId: string | null,
): Tournament {
  const player = enteredPlayers(tournament).find(
    (entrant) => entrant.id === entrantId,
  );
  if (!player) return tournament;

  const classes = tournament.classes.map((klass) =>
    withoutEntrant(klass, entrantId),
  );
  const waiting = tournament.entries.filter((entry) => entry.id !== entrantId);

  if (classId === null) {
    return { ...tournament, entries: [...waiting, player], classes };
  }

  return {
    ...tournament,
    entries: waiting,
    classes: classes.map((klass) =>
      klass.id === classId
        ? {
            ...klass,
            entrants: [
              ...klass.entrants,
              { ...player, seed: klass.entrants.length + 1 },
            ],
          }
        : klass,
    ),
  };
}

/** Take a player out of the tournament: waiting list, class and games. */
export function removeEntrant(
  tournament: Tournament,
  entrantId: string,
): Tournament {
  return {
    ...tournament,
    entries: tournament.entries.filter((entry) => entry.id !== entrantId),
    classes: tournament.classes.map((klass) =>
      withoutEntrant(klass, entrantId),
    ),
  };
}

/**
 * Split the whole field into the classes on the setup tab.
 *
 * Players are ordered by entering average, highest first, and the classes take
 * them in that order in as equal a share as the numbers allow. A game is kept
 * only when both of its players stay in the same class, so a player who moves
 * never leaves a game behind.
 */
export function sortIntoClasses(tournament: Tournament): Tournament {
  const count = tournament.classes.length;
  if (count === 0) return tournament;

  const players = enteredPlayers(tournament).sort(
    (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
  );
  const base = Math.floor(players.length / count);
  const extra = players.length % count;

  let cursor = 0;
  const classes = tournament.classes.map((klass, index) => {
    const size = base + (index < extra ? 1 : 0);
    const group = players.slice(cursor, cursor + size);
    cursor += size;
    const ids = new Set(group.map((player) => player.id));
    return {
      ...klass,
      entrants: group.map((player, position) => ({
        ...player,
        seed: position + 1,
      })),
      games: klass.games.filter(
        (game) => ids.has(game.p1Id) && ids.has(game.p2Id),
      ),
    };
  });

  return { ...tournament, entries: [], classes };
}

/**
 * A doubles class keeps teams, not the players a team already holds.
 *
 * A class pulled from eShoe starts with one row a player. Once a team is made
 * from two of them, the player rows are gone work: they are not teams, and the
 * games that name them belong to no team in this class. They are dropped so the
 * class shows its teams and nothing else.
 */
export function withTeamEntrants(klass: TournamentClass): TournamentClass {
  if (klass.format !== "doubles") return klass;

  const partnered = new Set<number>();
  for (const entrant of klass.entrants) {
    for (const partner of entrant.partners ?? []) {
      partnered.add(partner.playerId);
    }
  }
  if (partnered.size === 0) return klass;

  const loose = klass.entrants.filter(
    (entrant) =>
      (entrant.partners?.length ?? 0) === 0 && partnered.has(entrant.playerId),
  );
  if (loose.length === 0) return klass;

  const gone = new Set(loose.map((entrant) => entrant.id));
  return {
    ...klass,
    entrants: klass.entrants
      .filter((entrant) => !gone.has(entrant.id))
      .map((entrant, index) => ({ ...entrant, seed: index + 1 })),
    games: klass.games.filter(
      (game) => !gone.has(game.p1Id) && !gone.has(game.p2Id),
    ),
  };
}

/** A book saved before the waiting list existed has no `entries` field. */
export function withWaitingList(tournament: Tournament): Tournament {
  const entries = Array.isArray(tournament.entries) ? tournament.entries : [];
  return {
    ...tournament,
    entries,
    locked: Boolean(tournament.locked),
  };
}

export function createTournament(input: {
  name: string;
  sanctionId?: string;
  date?: string;
  city?: string;
  state?: string;
  director?: string;
}): Tournament {
  const now = Date.now();
  return {
    id: newId(),
    name: input.name.trim(),
    sanctionId: (input.sanctionId ?? "").trim(),
    date: input.date ?? new Date().toISOString().slice(0, 10),
    city: (input.city ?? "").trim(),
    state: (input.state ?? "").trim().toUpperCase(),
    director: (input.director ?? "").trim(),
    eshoeEventId: "",
    eshoeToken: "",
    entries: [],
    classes: [emptyClass("A")],
    locked: false,
    createdAt: now,
    updatedAt: now,
  };
}

/** The class's best entering average: the zero point for handicap. */
export function classBase(klass: TournamentClass): number {
  return klass.entrants.reduce((best, e) => Math.max(best, e.entryPct), 0);
}

/**
 * Handicap points a player gets in every game.
 *
 * NHPA handicap classes give the lower average a share of the gap to the best
 * entering average. `handicapPct` 0 means scratch: no points added.
 */
export function handicapPoints(
  entryPct: number,
  basePct: number,
  handicapPct: number,
): number {
  if (handicapPct <= 0) return 0;
  const gap = Math.max(0, basePct - entryPct);
  return Math.round((gap * handicapPct) / 100);
}

/**
 * The courts a class plays on, as eShoe writes them: `3-4`, `3,4` or `3`.
 *
 * The desk numbers its games the way eShoe does, so the courts on the desk are
 * the courts the director booked. A blank or unreadable value gives none, and
 * the draw then numbers its courts from one.
 */
export function courtNumbers(text: string | undefined): number[] {
  const value = (text ?? "").trim();
  if (!value) return [];

  const courts: number[] = [];
  for (const part of value.split(",")) {
    const piece = part.trim();
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(piece);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      for (let court = Math.min(from, to); court <= Math.max(from, to); court += 1) {
        courts.push(court);
      }
      continue;
    }
    const one = Number(piece);
    if (Number.isInteger(one) && one > 0) courts.push(one);
  }

  return [...new Set(courts)];
}

/**
 * Build a round robin with the circle method: one player stays put and the
 * others rotate, so every pair meets exactly once. An odd count gets a bye.
 *
 * Entrants are ordered by entering average first, which is how a class is
 * seeded on the sheet; the draw itself is deterministic for a given order, so
 * rebuilding it after a removal reshuffles as little as it can.
 *
 * The better seed is written first in every game, as eShoe writes it, so the
 * higher seed is on the left of the sheet.
 *
 * `courts` are the courts the class plays on, in order. Left out, the draw
 * numbers its courts from one; given, the games carry the courts the director
 * booked, so the desk and eShoe print the same court number.
 *
 * `rounds` 2 plays the same round robin a second time, so every pair meets
 * twice. The second set continues the round numbers.
 */
export function buildDraw(
  entrants: Entrant[],
  rounds = 1,
  courts: number[] = [],
): Game[] {
  const ordered = [...entrants].sort(
    (a, b) => b.entryPct - a.entryPct || a.name.localeCompare(b.name),
  );
  const seedOf = new Map(
    ordered.map((entrant, index) => [entrant.id, index + 1]),
  );
  const slots: (string | null)[] = ordered.map((entrant) => entrant.id);
  if (slots.length < 2) return [];
  if (slots.length % 2 === 1) slots.push(null);

  const games: Game[] = [];
  const lastRound = slots.length - 1;
  const perRound = slots.length / 2;
  const courtAt = (index: number) => courts[index] ?? index + 1;

  for (let round = 1; round <= lastRound; round += 1) {
    for (let i = 0; i < perRound; i += 1) {
      let a = slots[i];
      let b = slots[slots.length - 1 - i];
      if (!a || !b) continue;
      // The better seed is listed first, wherever the rotation put them.
      if ((seedOf.get(a) ?? 0) > (seedOf.get(b) ?? 0)) {
        [a, b] = [b, a];
      }
      games.push({
        id: newId(),
        round,
        court: courtAt(i),
        p1Id: a,
        p2Id: b,
        p1Points: null,
        p1Ringers: null,
        p2Points: null,
        p2Ringers: null,
        shoes: null,
        approved: false,
      });
    }

    const fixed = slots[0];
    const rest = slots.slice(1);
    rest.unshift(rest.pop() ?? null);
    slots.splice(0, slots.length, fixed, ...rest);
  }

  if (rounds < 2) return games;

  // The second time round: the same pairs, again in court order and again with
  // the better seed first.
  const second = games.map((game) => ({
    ...game,
    id: newId(),
    round: game.round + lastRound,
  }));

  return [...games, ...second];
}

/** The rounds a class plays: one round robin, or two. */
export function classRounds(klass: TournamentClass): number {
  return klass.rounds === 2 ? 2 : 1;
}

/**
 * How many courts one round needs. An odd field leaves one player on a bye, so
 * the round is half the field rounded down.
 */
export function courtsNeeded(entrantCount: number): number {
  return Math.max(1, Math.floor(entrantCount / 2));
}

/**
 * Shoes pitched in one game: the game's own figure, else the class's setting.
 * Null means nobody has said yet, which is normal for an unlimited-shoe game.
 */
export function gameShoes(
  game: Game,
  klass: TournamentClass,
): number | null {
  return game.shoes ?? klass.shoes;
}

/**
 * The shoes one player pitches in a game. A doubles team's shoes are shared
 * between its two partners, so the scores sheet shows one player's figure.
 */
export function playerShoes(
  shoes: number | null,
  doubles: boolean,
): number | null {
  if (shoes === null) return null;
  return doubles ? Math.round(shoes / 2) : shoes;
}

/**
 * The team figure a game keeps, from the one player's shoes typed on the
 * scores sheet. All four players in a doubles game throw the same number, so
 * a typed 20 is 20 for every player and 40 for each team.
 */
export function gameShoesFromPlayer(
  shoes: number | null,
  doubles: boolean,
): number | null {
  if (shoes === null) return null;
  return doubles ? shoes * 2 : shoes;
}

/** Why a game's score cannot stand, as short sentences for the row. */
export function gameProblems(
  game: Game,
  shoes: number | null,
  cap: number = MAX_POINTS,
): string[] {
  const problems: string[] = [];
  const sides = [
    { label: "first player", points: game.p1Points, ringers: game.p1Ringers },
    { label: "second player", points: game.p2Points, ringers: game.p2Ringers },
  ];

  for (const side of sides) {
    if (side.points === null && side.ringers === null) continue;
    if (side.points === null || side.ringers === null) {
      problems.push(`${side.label}: enter points and ringers together`);
      continue;
    }
    if (side.points < 0) problems.push(`${side.label}: points below zero`);
    if (side.points > cap) {
      problems.push(`${side.label}: over ${cap} points`);
    }
    if (side.ringers < 0) problems.push(`${side.label}: ringers below zero`);
    if (shoes !== null && shoes > 0 && side.ringers > shoes) {
      problems.push(`${side.label}: more ringers than ${shoes} shoes`);
    }
  }

  return problems;
}

/** One line of the standings sheet. */
export type Standing = {
  entrant: Entrant;
  place: number;
  handicap: number;
  played: number;
  wins: number;
  losses: number;
  ties: number;
  /** Points scored: the final score, with the handicap already in it. */
  points: number;
  ringers: number;
  shoes: number;
  /** Ringers per shoe pitched, as a percentage. */
  ringerPct: number;
  /** Ringer percentage minus entering average. */
  overAverage: number;
  hiGamePoints: number;
  hiGamePercent: number;
};

function compareNumber(a: number, b: number): number {
  return b - a;
}

/**
 * Rank one class.
 *
 * Every order starts with wins, then losses. The class's method decides what
 * separates players on the same record; a method that runs out of rules falls
 * back to the entering average, then to the name, so the sheet is stable.
 */
export function standings(klass: TournamentClass): Standing[] {
  const basePct = classBase(klass);

  const rows = new Map<string, Standing>();
  for (const entrant of klass.entrants) {
    rows.set(entrant.id, {
      entrant,
      place: 0,
      handicap: handicapPoints(entrant.entryPct, basePct, klass.handicapPct),
      played: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      points: 0,
      ringers: 0,
      shoes: 0,
      ringerPct: 0,
      overAverage: 0,
      hiGamePoints: 0,
      hiGamePercent: 0,
    });
  }

  for (const game of klass.games) {
    const p1 = rows.get(game.p1Id);
    const p2 = rows.get(game.p2Id);
    if (!p1 || !p2) continue;
    if (
      game.p1Points === null ||
      game.p1Ringers === null ||
      game.p2Points === null ||
      game.p2Ringers === null
    ) {
      continue;
    }

    p1.played += 1;
    p2.played += 1;
    p1.points += game.p1Points;
    p2.points += game.p2Points;
    p1.ringers += game.p1Ringers;
    p2.ringers += game.p2Ringers;
    // An unlimited-shoe game still counts its ringers; it counts shoes only
    // once somebody writes down how many were pitched.
    const shoes = gameShoes(game, klass);
    p1.shoes += shoes ?? 0;
    p2.shoes += shoes ?? 0;

    if (game.p1Points > p1.hiGamePoints) p1.hiGamePoints = game.p1Points;
    if (game.p2Points > p2.hiGamePoints) p2.hiGamePoints = game.p2Points;
    const p1GamePct = shoes ? (game.p1Ringers / shoes) * 100 : 0;
    const p2GamePct = shoes ? (game.p2Ringers / shoes) * 100 : 0;
    if (p1GamePct > p1.hiGamePercent) p1.hiGamePercent = p1GamePct;
    if (p2GamePct > p2.hiGamePercent) p2.hiGamePercent = p2GamePct;

    if (game.p1Points > game.p2Points) {
      p1.wins += 1;
      p2.losses += 1;
    } else if (game.p2Points > game.p1Points) {
      p2.wins += 1;
      p1.losses += 1;
    } else {
      p1.ties += 1;
      p2.ties += 1;
    }
  }

  for (const row of rows.values()) {
    row.ringerPct = row.shoes > 0 ? (row.ringers / row.shoes) * 100 : 0;
    row.overAverage = row.ringerPct - row.entrant.entryPct;
  }

  const method =
    RANK_METHODS.find((entry) => entry.id === klass.rankMethod) ??
    RANK_METHODS[0];

  /** Read a rule for one player against the rest of their tied group. */
  const compareRule = (
    rule: TieBreak,
    a: Standing,
    b: Standing,
    inner: Map<string, number>,
  ): number => {
    switch (rule) {
      case "headToHead":
        return (
          (inner.get(b.entrant.id) ?? 0) - (inner.get(a.entrant.id) ?? 0)
        );
      case "overAverage":
        return compareNumber(a.overAverage, b.overAverage);
      case "points":
        return compareNumber(a.points, b.points);
      case "ringerPercent":
        return compareNumber(a.ringerPct, b.ringerPct);
      case "seed":
        return (a.entrant.seed || 999) - (b.entrant.seed || 999);
      case "entryAvg":
        return compareNumber(a.entrant.entryPct, b.entrant.entryPct);
    }
  };

  // Rank by record first, then settle each tied group on the class's method.
  const byRecord = [...rows.values()].sort((a, b) =>
    a.wins !== b.wins ? b.wins - a.wins : a.losses - b.losses,
  );

  const ranked: Standing[] = [];
  let cursor = 0;

  while (cursor < byRecord.length) {
    const head = byRecord[cursor];
    const group: Standing[] = [];
    while (
      cursor < byRecord.length &&
      byRecord[cursor].wins === head.wins &&
      byRecord[cursor].losses === head.losses
    ) {
      group.push(byRecord[cursor]);
      cursor += 1;
    }

    if (group.length === 1) {
      ranked.push(group[0]);
      continue;
    }

    // Wins against the other players on this same record. Counting inside the
    // group keeps head-to-head sensible when three players split their games in
    // a circle: then it settles nothing, and the next rule decides.
    const members = new Map(group.map((row) => [row.entrant.id, row]));
    const inner = new Map<string, number>();
    for (const row of group) inner.set(row.entrant.id, 0);

    for (const game of klass.games) {
      if (!members.has(game.p1Id) || !members.has(game.p2Id)) continue;
      if (
        game.p1Points === null ||
        game.p1Ringers === null ||
        game.p2Points === null ||
        game.p2Ringers === null
      ) {
        continue;
      }
      const p1 = rows.get(game.p1Id);
      const p2 = rows.get(game.p2Id);
      if (!p1 || !p2) continue;
      if (game.p1Points > game.p2Points) {
        inner.set(p1.entrant.id, (inner.get(p1.entrant.id) ?? 0) + 1);
      } else if (game.p2Points > game.p1Points) {
        inner.set(p2.entrant.id, (inner.get(p2.entrant.id) ?? 0) + 1);
      }
    }

    group.sort((a, b) => {
      for (const rule of method.tieBreaks) {
        const result = compareRule(rule, a, b, inner);
        if (result !== 0) return result;
      }
      if (a.entrant.entryPct !== b.entrant.entryPct) {
        return compareNumber(a.entrant.entryPct, b.entrant.entryPct);
      }
      return a.entrant.name.localeCompare(b.entrant.name);
    });

    ranked.push(...group);
  }

  ranked.forEach((row, position) => {
    row.place = position + 1;
  });

  return ranked;
}

export type ResultsPlayer = {
  PlayerID: string;
  PlayerName: string;
  Shoes: string;
  Ringers: string;
  Points: string;
  EventClass: string;
  ClassRank: string;
  Wins: string;
  Losses: string;
  HiGamePercent: string;
  HiGamePoints: string;
  PrevGamePercent: null;
};

export type ResultsPayload = {
  EventID: string;
  Token: string;
  Players: ResultsPlayer[];
};

/**
 * One doubles partner's own totals across the team's played games.
 *
 * HSMaster keeps the team members' shoes, ringers and high game apart
 * (`TournamentTeamEntrants.PlayerOneShoes`, `PlayerOneRingers`,
 * `PlayerOneHiGame` and the same for player two), and posts one row per
 * partner. Each partner threw the team's shoes shared between the partners.
 * A game with no per-partner ringers splits the team's ringers between the
 * partners so the two rows add up to the team.
 */
function partnerTotals(
  klass: TournamentClass,
  entrant: Entrant,
  partner: TeamPlayer,
  index: number,
): { shoes: number; ringers: number; hiGamePercent: number } {
  const count = Math.max(entrant.partners?.length ?? 0, 1);
  let shoes = 0;
  let ringers = 0;
  let hiGamePercent = 0;

  for (const game of klass.games) {
    if (game.p1Id !== entrant.id && game.p2Id !== entrant.id) continue;
    if (
      game.p1Points === null ||
      game.p1Ringers === null ||
      game.p2Points === null ||
      game.p2Ringers === null
    ) {
      continue;
    }
    const first = game.p1Id === entrant.id;
    const teamRingers = first ? game.p1Ringers : game.p2Ringers;
    const total = gameShoes(game, klass) ?? 0;
    const each = Math.round(total / count);
    const base = Math.floor(teamRingers / count);
    const rest = teamRingers - base * count;
    const lines = (first ? game.p1Lines : game.p2Lines) ?? [];
    const own =
      lines.find((one) => one.playerId === partner.playerId)?.ringers ??
      base + (index < rest ? 1 : 0);

    shoes += each;
    ringers += own;
    if (each > 0) {
      const pct = (own / each) * 100;
      if (pct > hiGamePercent) hiGamePercent = pct;
    }
  }

  return { shoes, ringers, hiGamePercent };
}

/**
 * The `/api/eventresults` body, exactly as HSMaster built it: every value is a
 * string, even the numbers, and `PrevGamePercent` is always null.
 *
 * A doubles team sends one row per partner, the way HSMaster posted it. Each
 * row carries that partner's own card number, name, shoes, ringers and high
 * game; the points, record and place are the team's, since eShoe scores the
 * team as one side.
 */
export function resultsPayload(
  tournament: Tournament,
  klass: TournamentClass,
): ResultsPayload {
  const players: ResultsPlayer[] = [];

  for (const row of standings(klass)) {
    const partners = row.entrant.partners ?? [];

    if (partners.length === 0) {
      players.push({
        PlayerID: String(row.entrant.playerId),
        PlayerName: row.entrant.name,
        Shoes: String(row.shoes),
        Ringers: String(row.ringers),
        Points: String(row.points),
        EventClass: klass.name,
        ClassRank: String(row.place),
        Wins: String(row.wins),
        Losses: String(row.losses),
        HiGamePercent: row.hiGamePercent.toFixed(2),
        HiGamePoints: String(row.hiGamePoints),
        PrevGamePercent: null,
      });
      continue;
    }

    partners.forEach((partner, index) => {
      const own = partnerTotals(klass, row.entrant, partner, index);
      players.push({
        PlayerID: String(partner.playerId),
        PlayerName: partner.name,
        Shoes: String(own.shoes),
        Ringers: String(own.ringers),
        Points: String(row.points),
        EventClass: klass.name,
        ClassRank: String(row.place),
        Wins: String(row.wins),
        Losses: String(row.losses),
        HiGamePercent: own.hiGamePercent.toFixed(2),
        HiGamePoints: String(row.hiGamePoints),
        PrevGamePercent: null,
      });
    });
  }

  return {
    EventID: tournament.eshoeEventId.trim(),
    Token: tournament.eshoeToken.trim(),
    Players: players,
  };
}

/** How many games a player has a complete score for. */
export function scoredGames(klass: TournamentClass): number {
  return klass.games.filter(
    (game) =>
      game.p1Points !== null &&
      game.p1Ringers !== null &&
      game.p2Points !== null &&
      game.p2Ringers !== null,
  ).length;
}

/** Sanction ids look like `03-16-001`: charter, year, serial. */
export function sanctionLooksValid(value: string): boolean {
  return /^\d{2}-\d{2}-\d{3}$/.test(value.trim());
}

/** A stored date is `YYYY-MM-DD`; noon keeps it on the right day everywhere. */
export function dayLabel(date: string): string {
  if (!date) return "No date";
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}
