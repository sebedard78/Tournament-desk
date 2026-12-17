/**
 * The payout calculator: entry fees in, places paid out.
 *
 * Every class plays for its own money. The entry fees of the people in one
 * class make that class's payout pot, after the user fee is taken from each
 * person's entry fee. A class with 6 or more entries pays 3 places; a class
 * with fewer than 6 pays 2 places (one entry pays 1 place).
 *
 * Expenses for the whole tournament come out of the entry money first, and
 * sponsor money for the whole tournament is added. Both are divided across
 * the classes by the entry money each class makes, so the whole prize pool
 * is split before any class pays its places.
 *
 * Each payout is rounded to the nearest $5 or $10. When 3 places pay, 3rd
 * place gets the entry fee back instead of a percent, and the rounded amount
 * never passes the pot. Anything left after the places are paid is the
 * overage. The overage from every class is one pool: it goes to the classes
 * that have a junior in it, to bring their juniors up to the adult fee. What
 * is left goes to the club, but sponsor money never goes to the club: any
 * sponsor money that rounding leaves unspent is kept apart from the club's
 * share.
 */
import {
  isDoubles,
  type ExpenseItem,
  type PayoutRound,
  type PayoutSettings,
  type Tournament,
  type TournamentClass,
} from "./tournament";

/** A class pays 3 places from this many entries. */
export const PLACES_FROM_ENTRIES = 6;

export const DEFAULT_PAYOUT_SETTINGS: PayoutSettings = {
  entryFee: 0,
  juniorFee: 0,
  userFee: 0,
  sponsor: 0,
  expenses: 0,
  expenseItems: [],
  roundTo: 5,
  threePlaces: [50, 30],
  twoPlaces: [60, 40],
};

function moneyNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return number;
}

function pctNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return number;
}

function roundNumber(value: unknown, fallback: PayoutRound): PayoutRound {
  const number = Number(value);
  if (number === 0 || number === 5 || number === 10) return number;
  return fallback;
}

/** Itemized expenses, or one line for a book saved with only a total. */
function expenseList(value: unknown, legacyTotal: number): ExpenseItem[] {
  if (Array.isArray(value)) {
    return value.map((raw, index) => {
      const item = (raw ?? {}) as Partial<ExpenseItem>;
      return {
        id:
          typeof item.id === "string" && item.id
            ? item.id
            : `expense-${index + 1}`,
        label: typeof item.label === "string" ? item.label : "",
        amount: moneyNumber(item.amount, 0),
      };
    });
  }
  return legacyTotal > 0
    ? [{ id: "expenses", label: "Expenses", amount: legacyTotal }]
    : [];
}

/** The payout settings a tournament has, with the defaults filled in. */
export function payoutSettings(tournament: Tournament): PayoutSettings {
  const saved = tournament.payout;
  const three = Array.isArray(saved?.threePlaces) ? saved.threePlaces : [];
  const two = Array.isArray(saved?.twoPlaces) ? saved.twoPlaces : [];
  const legacyExpenses = moneyNumber(
    saved?.expenses,
    DEFAULT_PAYOUT_SETTINGS.expenses,
  );
  const expenseItems = expenseList(saved?.expenseItems, legacyExpenses);
  const expenses = roundCents(
    expenseItems.reduce((sum, item) => sum + item.amount, 0),
  );
  return {
    entryFee: moneyNumber(saved?.entryFee, DEFAULT_PAYOUT_SETTINGS.entryFee),
    juniorFee: moneyNumber(saved?.juniorFee, DEFAULT_PAYOUT_SETTINGS.juniorFee),
    userFee: moneyNumber(saved?.userFee, DEFAULT_PAYOUT_SETTINGS.userFee),
    sponsor: moneyNumber(saved?.sponsor, DEFAULT_PAYOUT_SETTINGS.sponsor),
    expenses,
    expenseItems,
    roundTo: roundNumber(saved?.roundTo, DEFAULT_PAYOUT_SETTINGS.roundTo),
    threePlaces: [
      pctNumber(three[0], DEFAULT_PAYOUT_SETTINGS.threePlaces[0]),
      pctNumber(three[1], DEFAULT_PAYOUT_SETTINGS.threePlaces[1]),
    ],
    twoPlaces: [
      pctNumber(two[0], DEFAULT_PAYOUT_SETTINGS.twoPlaces[0]),
      pctNumber(two[1], DEFAULT_PAYOUT_SETTINGS.twoPlaces[1]),
    ],
  };
}

/** Division codes that make a whole class a junior class. */
const JUNIOR_CLASS_CODES = new Set(["CA", "CB", "CG", "JB", "JG", "JR"]);

/** Whether a division name says junior or cadet. */
export function juniorDivision(division: string | undefined): boolean {
  const text = (division ?? "").trim().toLowerCase();
  if (!text) return false;
  return text.includes("junior") || text.includes("cadet");
}

/**
 * Whether one person pays the junior fee. Their own division decides when it
 * is known; a blank division falls back to the class division.
 */
function personIsJunior(
  division: string | undefined,
  classJunior: boolean,
): boolean {
  if ((division ?? "").trim()) return juniorDivision(division);
  return classJunior;
}

export type PayoutPlace = {
  /** 1, 2 or 3. */
  place: number;
  /** Percent of the class pot this place takes; null when it gets the entry fee back. */
  pct: number | null;
  /** Dollars paid to this place after rounding. */
  amount: number;
  /** True when this place is paid the entry fee back instead of a percent. */
  entryBack?: boolean;
};

export type ClassPayout = {
  klass: TournamentClass;
  /** Entries: teams in doubles, players in singles. */
  entries: number;
  /** People whose entry fees make the pot: two per doubles team. */
  people: number;
  /** People paying the adult entry fee. */
  adults: number;
  /** People paying the junior entry fee. */
  juniors: number;
  /** Entry fees collected before the user fee. */
  collected: number;
  /** User fees taken out of the entry fees. */
  userFees: number;
  /** Money the class makes before tournament expenses and sponsor. */
  pot: number;
  /** Share of the tournament expenses taken from this class. */
  expenseShare: number;
  /** Sponsor money that brings this class's juniors up to the adult fee. */
  juniorTopUp: number;
  /** Sponsor money that makes this class even with the same-size classes. */
  sizeTopUp: number;
  /** Share of the tournament sponsor money added to this class. */
  sponsorShare: number;
  /** Money the class plays for after expenses and sponsor, before rounding. */
  classPrize: number;
  /** Dollars the rounded places pay from the class's own money. */
  basePaidOut: number;
  /** Rounding overage this class puts into the tournament pool. */
  poolIn: number;
  /** Share of the tournament overage this class gets; classes with juniors only. */
  poolShare: number;
  /** Money this class plays for after its overage share. */
  prizePool: number;
  /** Final dollars paid out to the places after rounding. */
  paidOut: number;
  places: PayoutPlace[];
  /** Money left after the final rounded payouts; goes to the club. */
  overage: number;
  /** Adult fee minus junior fee, for each junior in this class. */
  need: number;
};

export type PayoutTotals = {
  collected: number;
  userFees: number;
  pot: number;
  /** Sponsor money entered for the whole tournament. */
  sponsor: number;
  /** Expenses entered for the whole tournament. */
  expenses: number;
  /** Expenses that come out of entry money; never more than the pot. */
  expensesTaken: number;
  /** Entry money after expenses plus sponsor money. */
  prizeMoney: number;
  basePaidOut: number;
  paidOut: number;
  /** Overage from every class, as one pool for the whole tournament. */
  overage: number;
  adults: number;
  juniors: number;
  /** Classes with at least one junior. */
  juniorClasses: number;
  /** Adult fee minus junior fee, for every junior in those classes. */
  juniorDifference: number;
  /** Overage given to the classes with juniors. */
  toJuniors: number;
  /** Part of that share that raised the rounded payouts. */
  extraPaid: number;
  /** Entry-money overage for the club. Sponsor money never goes here. */
  toClub: number;
  /** Sponsor money not paid out after rounding; not given to the club. */
  sponsorNotPaid: number;
};

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Round dollars to the nearest $5 or $10; 0 keeps cents. */
export function roundPayout(amount: number, step: number): number {
  if (!(step > 0)) return roundCents(amount);
  return Math.round(amount / step) * step;
}

/**
 * Split a dollar amount across classes by their share of the entry money.
 * The shares add up to the amount, to the cent.
 */
function shareByPot(amount: number, pots: number[]): number[] {
  const totalCents = Math.round(Math.max(0, amount) * 100);
  const potCents = pots.map((pot) => Math.round(Math.max(0, pot) * 100));
  const potSum = potCents.reduce((sum, cents) => sum + cents, 0);
  if (totalCents <= 0 || potSum <= 0) return pots.map(() => 0);
  let left = totalCents;
  const parts = potCents.map((cents, index) => {
    const exact = (totalCents * cents) / potSum;
    const floor = Math.floor(exact);
    left -= floor;
    return { index, cents: floor, frac: exact - floor };
  });
  parts.sort((a, b) => b.frac - a.frac);
  for (let step = 0; step < left; step += 1) {
    parts[step % parts.length].cents += 1;
  }
  const out = pots.map(() => 0);
  for (const part of parts) out[part.index] = part.cents / 100;
  return out;
}

/** Rounded places for one class pot. */
function payPlaces(
  klass: TournamentClass,
  flagsCount: number,
  juniors: number,
  pot: number,
  settings: PayoutSettings,
  /**
   * The class prize with no sponsor money. Given when sponsor money is in the
   * pot: 3rd place then takes its no-sponsor ratio (the entry fee back as a
   * share of the no-sponsor prize) of the whole prize pool, so it gets more
   * than the fee back when the pool is bigger.
   */
  noSponsorPrize?: number,
): { places: PayoutPlace[]; paidOut: number } {
  const doubles = isDoubles(klass);
  const entries = klass.entrants.length;
  const placeCount =
    entries === 0 ? 0 : entries >= PLACES_FROM_ENTRIES ? 3 : Math.min(2, entries);
  const step = settings.roundTo;

  // "Their money back": the entry fee. A doubles team is two people, so both
  // fees come back. A class of juniors gets the junior fee back.
  const peoplePerEntry = doubles ? 2 : 1;
  const perPerson =
    flagsCount > 0 && juniors === flagsCount
      ? settings.juniorFee
      : settings.entryFee;
  const entryBackRaw = Math.max(0, perPerson * peoplePerEntry);

  const sponsoredThird =
    placeCount === 3 && noSponsorPrize !== undefined && noSponsorPrize > 0;
  // 3rd place never takes more than the share left after 1st and 2nd, so
  // 2nd place keeps its percent and stays ahead of 3rd.
  const thirdLeft = Math.max(
    0,
    100 - Math.max(0, settings.threePlaces[0]) - Math.max(0, settings.threePlaces[1]),
  );
  const thirdPct = sponsoredThird
    ? Math.round(
        Math.min(thirdLeft, (entryBackRaw / noSponsorPrize) * 100) * 100,
      ) / 100
    : 0;

  // Percent shares for the places that take part of the pot. With 3 places
  // and no sponsor money, 3rd place gets the entry fee back instead of a share.
  const pcts: number[] =
    placeCount === 3
      ? sponsoredThird
        ? [settings.threePlaces[0], settings.threePlaces[1], thirdPct]
        : settings.threePlaces
      : placeCount === 2
        ? settings.twoPlaces
        : placeCount === 1
          ? [100]
          : [];
  const amounts = pcts.map((pct) =>
    Math.max(0, roundPayout((pot * Math.max(0, pct)) / 100, step)),
  );

  const entryBackPlace = placeCount === 3 && !sponsoredThird;
  const entryBack = entryBackPlace
    ? Math.max(0, roundPayout(entryBackRaw, step))
    : 0;

  // Rounded payouts never pass the pot: trim the percent places from the last
  // one back, a whole step at a time, then the entry fee back if needed.
  const allAmounts = entryBackPlace ? [...amounts, entryBack] : amounts;
  const total = roundCents(
    allAmounts.reduce((sum, amount) => sum + amount, 0),
  );
  if (total > pot) {
    let excess = roundCents(total - pot);
    const unit = step > 0 ? step : 0.01;
    const order: number[] = [];
    for (let index = amounts.length - 1; index >= 0; index -= 1) {
      order.push(index);
    }
    if (entryBackPlace) order.push(allAmounts.length - 1);
    for (const index of order) {
      if (excess <= 0) break;
      const trim = Math.min(
        allAmounts[index],
        Math.ceil(excess / unit - 1e-9) * unit,
      );
      allAmounts[index] = roundCents(allAmounts[index] - trim);
      excess = roundCents(excess - trim);
    }
  }

  const places: PayoutPlace[] = amounts.map((_amount, index) => ({
    place: index + 1,
    pct: Math.max(0, pcts[index]),
    amount: roundCents(allAmounts[index]),
  }));
  if (entryBackPlace) {
    places.push({
      place: 3,
      pct: null,
      amount: roundCents(allAmounts[allAmounts.length - 1]),
      entryBack: true,
    });
  }

  const paidOut = roundCents(
    places.reduce((sum, place) => sum + place.amount, 0),
  );
  return { places, paidOut };
}

/**
 * One class's own payout from its own entries: its pot, its rounded places,
 * and its rounding overage. The tournament expenses and sponsor are added by
 * `payoutTournament`.
 */
export function classPayout(
  klass: TournamentClass,
  settings: PayoutSettings,
): ClassPayout {
  const doubles = isDoubles(klass);
  const classJunior = JUNIOR_CLASS_CODES.has(
    (klass.division ?? "").trim().toUpperCase(),
  );
  const flags: boolean[] = [];

  for (const entrant of klass.entrants) {
    const partners = entrant.partners ?? [];
    if (doubles && partners.length > 0) {
      for (const partner of partners) {
        flags.push(
          personIsJunior(
            partner.division?.trim() || entrant.division,
            classJunior,
          ),
        );
      }
    } else {
      flags.push(personIsJunior(entrant.division, classJunior));
    }
  }

  const adults = flags.filter((junior) => !junior).length;
  const juniors = flags.length - adults;
  let collectedRaw = 0;
  let potRaw = 0;
  for (const junior of flags) {
    const fee = junior ? settings.juniorFee : settings.entryFee;
    collectedRaw += fee;
    potRaw += Math.max(0, fee - settings.userFee);
  }
  const collected = roundCents(collectedRaw);
  const pot = roundCents(Math.max(0, potRaw));

  const base = payPlaces(klass, flags.length, juniors, pot, settings);
  const overage = Math.max(0, roundCents(pot - base.paidOut));
  const gap = Math.max(0, settings.entryFee - settings.juniorFee);

  return {
    klass,
    entries: klass.entrants.length,
    people: flags.length,
    adults,
    juniors,
    collected,
    userFees: roundCents(collected - pot),
    pot,
    expenseShare: 0,
    juniorTopUp: 0,
    sizeTopUp: 0,
    sponsorShare: 0,
    classPrize: pot,
    basePaidOut: base.paidOut,
    poolIn: overage,
    poolShare: 0,
    prizePool: base.paidOut,
    paidOut: base.paidOut,
    places: base.places,
    overage,
    need: roundCents(juniors * gap),
  };
}

/**
 * Whole-tournament payouts.
 *
 * Tournament expenses come out of the entry money first, then sponsor money
 * is added. Both are divided across the classes by the entry money each class
 * makes, so every class plays for its share of the whole prize pool.
 *
 * Sponsor money first makes a class with a junior even with a class of the
 * same size that has no junior: each junior gets the difference between the
 * adult fee and the junior fee. When the sponsor money is short of that, it
 * is shared equally per junior. Next, what is left brings every class up to
 * the highest class prize among the classes with the same number of entries
 * and the same format, so classes of the same size are even. What is still
 * left is shared equally per player.
 *
 * When sponsor money is in a class's prize, 3rd place takes the same share of
 * the whole prize pool that the entry fee back is of the class prize with no
 * sponsor money, capped at the share left after 1st and 2nd, so it gets more
 * than the fee back on a bigger pool while 2nd place stays clearly ahead.
 *
 * The overage from every class is one pool. It goes to the classes that have
 * a junior in it, up to the junior fee difference still not covered by the
 * sponsor top-up. Shares are equal per junior, and each class pays its
 * rounded places again from its share. What is left after the payouts goes to
 * the club, but only out of entry money: sponsor money that rounding leaves
 * unspent is kept apart and never goes to the club.
 */
export function payoutTournament(
  classes: TournamentClass[],
  settings: PayoutSettings,
): { results: ClassPayout[]; totals: PayoutTotals } {
  const own = classes.map((klass) => classPayout(klass, settings));

  // Tournament money: expenses come out of entry money, then sponsor is added.
  const potCents = own.reduce(
    (sum, result) => sum + Math.round(result.pot * 100),
    0,
  );
  const pot = potCents / 100;
  const sponsor = roundCents(Math.max(0, settings.sponsor));
  const expenses = roundCents(Math.max(0, settings.expenses));
  const expensesTaken = roundCents(Math.min(expenses, pot));
  const prizeMoney = roundCents(pot - expensesTaken + sponsor);

  const gap = Math.max(0, settings.entryFee - settings.juniorFee);
  const expenseShares = shareByPot(
    expensesTaken,
    own.map((result) => result.pot),
  );

  // Sponsor money first brings each junior up to the adult fee, so a class
  // with a junior plays for what a class of the same size without one does.
  const juniorNeeds = own.map((result) =>
    result.juniors > 0 && gap > 0 ? roundCents(result.juniors * gap) : 0,
  );
  const totalJuniorNeed = roundCents(
    juniorNeeds.reduce((sum, need) => sum + need, 0),
  );
  const juniorTopUpTotal = roundCents(Math.min(sponsor, totalJuniorNeed));
  const juniorTopUps = shareByPot(juniorTopUpTotal, juniorNeeds);
  let sponsorLeft = roundCents(sponsor - juniorTopUpTotal);

  // Next, sponsor money makes classes of the same size even: every class is
  // brought up to the highest class prize among the classes with the same
  // number of entries and the same format.
  const baseAfterJunior = own.map((result, index) =>
    roundCents(result.pot - expenseShares[index] + juniorTopUps[index]),
  );
  const sizeGroups = new Map<string, number[]>();
  own.forEach((result, index) => {
    if (result.entries <= 0) return;
    const key = `${isDoubles(result.klass) ? "D" : "S"}:${result.entries}`;
    const group = sizeGroups.get(key) ?? [];
    group.push(index);
    sizeGroups.set(key, group);
  });
  const sizeNeeds = own.map(() => 0);
  for (const group of sizeGroups.values()) {
    const top = Math.max(...group.map((index) => baseAfterJunior[index]));
    for (const index of group) {
      sizeNeeds[index] = roundCents(
        Math.max(0, top - baseAfterJunior[index]),
      );
    }
  }
  const totalSizeNeed = roundCents(
    sizeNeeds.reduce((sum, need) => sum + need, 0),
  );
  const sizeTopUpTotal = roundCents(Math.min(sponsorLeft, totalSizeNeed));
  const sizeTopUps =
    sizeTopUpTotal > 0
      ? shareByPot(sizeTopUpTotal, sizeNeeds)
      : own.map(() => 0);
  sponsorLeft = roundCents(sponsorLeft - sizeTopUpTotal);

  // What is left of the sponsor money is shared equally per player, so two
  // classes of the same size stay even.
  const sponsorShares = shareByPot(
    sponsorLeft,
    own.map((result) => result.people),
  );

  const baseResults = own.map((result, index): ClassPayout => {
    const expenseShare = expenseShares[index];
    const juniorTopUp = juniorTopUps[index];
    const sizeTopUp = sizeTopUps[index];
    const sponsorShare = roundCents(
      juniorTopUp + sizeTopUp + sponsorShares[index],
    );
    const classPrize = roundCents(result.pot - expenseShare + sponsorShare);
    const noSponsorPrize = roundCents(result.pot - expenseShare);
    const base = payPlaces(
      result.klass,
      result.people,
      result.juniors,
      classPrize,
      settings,
      sponsorShare > 0 ? noSponsorPrize : undefined,
    );
    return {
      ...result,
      expenseShare,
      juniorTopUp,
      sizeTopUp,
      sponsorShare,
      classPrize,
      basePaidOut: base.paidOut,
      poolIn: Math.max(0, roundCents(classPrize - base.paidOut)),
      prizePool: base.paidOut,
      paidOut: base.paidOut,
      places: base.places,
      overage: 0,
    };
  });

  const poolCents = Math.round(
    baseResults.reduce((sum, result) => sum + result.poolIn, 0) * 100,
  );
  const juniorResults = baseResults.filter(
    (result) => result.juniors > 0 && gap > 0,
  );
  const totalJuniors = juniorResults.reduce(
    (sum, result) => sum + result.juniors,
    0,
  );
  const needLeftFor = (result: ClassPayout): number =>
    roundCents(Math.max(0, result.juniors * gap - result.juniorTopUp));
  const totalNeedCents = Math.round(
    juniorResults.reduce((sum, result) => sum + needLeftFor(result), 0) * 100,
  );
  const fullNeedCents = Math.round(
    juniorResults.reduce((sum, result) => sum + result.juniors * gap, 0) * 100,
  );

  // Share of the pool for each class with juniors.
  const shares = new Map<string, number>();
  if (totalJuniors > 0 && poolCents > 0) {
    if (poolCents >= totalNeedCents) {
      for (const result of juniorResults) {
        shares.set(result.klass.id, needLeftFor(result));
      }
    } else {
      // Equal per junior. Work in cents so the shares add up to the pool.
      let left = poolCents;
      const parts = juniorResults.map((result) => {
        const exact = (poolCents * result.juniors) / totalJuniors;
        const cents = Math.floor(exact);
        left -= cents;
        return { id: result.klass.id, cents, frac: exact - cents };
      });
      parts.sort((a, b) => b.frac - a.frac);
      for (let index = 0; index < left; index += 1) {
        parts[index % parts.length].cents += 1;
      }
      for (const part of parts) {
        shares.set(part.id, part.cents / 100);
      }
    }
  }

  const results = baseResults.map((result): ClassPayout => {
    const share = roundCents(shares.get(result.klass.id) ?? 0);
    if (share <= 0) {
      // Its rounding overage went into the pool; nothing is left in the class.
      return { ...result, poolShare: 0, prizePool: result.basePaidOut, overage: 0 };
    }
    const prizePool = roundCents(result.basePaidOut + share);
    const paid = payPlaces(
      result.klass,
      result.people,
      result.juniors,
      prizePool,
      settings,
      result.sponsorShare > 0
        ? roundCents(result.pot - result.expenseShare)
        : undefined,
    );
    return {
      ...result,
      poolShare: share,
      prizePool,
      places: paid.places,
      paidOut: paid.paidOut,
      overage: Math.max(0, roundCents(prizePool - paid.paidOut)),
    };
  });

  const sums = results.reduce(
    (sum, result) => ({
      collected: sum.collected + result.collected,
      userFees: sum.userFees + result.userFees,
      basePaidOut: sum.basePaidOut + result.basePaidOut,
      paidOut: sum.paidOut + result.paidOut,
      adults: sum.adults + result.adults,
      juniors: sum.juniors + result.juniors,
      poolShare: sum.poolShare + result.poolShare,
    }),
    {
      collected: 0,
      userFees: 0,
      basePaidOut: 0,
      paidOut: 0,
      adults: 0,
      juniors: 0,
      poolShare: 0,
    },
  );

  const paidOut = roundCents(sums.paidOut);
  // Money left after the payouts, split so the club only gets entry money.
  const unspent = Math.max(0, roundCents(prizeMoney - paidOut));
  const sponsorNotPaid = roundCents(Math.min(sponsor, unspent));
  const totals: PayoutTotals = {
    collected: roundCents(sums.collected),
    userFees: roundCents(sums.userFees),
    pot,
    sponsor,
    expenses,
    expensesTaken,
    prizeMoney,
    basePaidOut: roundCents(sums.basePaidOut),
    paidOut,
    overage: Math.max(0, roundCents(prizeMoney - sums.basePaidOut)),
    adults: sums.adults,
    juniors: sums.juniors,
    juniorClasses: baseResults.filter((result) => result.juniors > 0).length,
    juniorDifference: roundCents(fullNeedCents / 100),
    toJuniors: roundCents(sums.poolShare),
    extraPaid: Math.max(0, roundCents(paidOut - sums.basePaidOut)),
    toClub: roundCents(unspent - sponsorNotPaid),
    sponsorNotPaid,
  };

  return { results, totals };
}

/** Dollars, as the payout sheet writes them: `$12.50`. */
export function money(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? "-" : "";
  return `${sign}$${Math.abs(safe).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
