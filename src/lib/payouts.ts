/**
 * The payout calculator: entry fees in, places paid out.
 *
 * Every class plays for its own money. The entry fees of the people in one
 * class make that class's payout pot, after the user fee is taken from each
 * person's entry fee. A class with 6 or more entries pays 3 places; a class
 * with fewer than 6 pays 2 places (one entry pays 1 place).
 *
 * Each payout is rounded to the nearest $5 or $10. When 3 places pay, 3rd
 * place gets the entry fee back instead of a percent, and the rounded amount
 * never passes the pot. Anything left after the places are paid is the
 * overage. The overage from every class is one pool: it goes to the juniors
 * first, to bring them up to the adult fee, then the rest goes to the club.
 */
import {
  isDoubles,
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

/** The payout settings a tournament has, with the defaults filled in. */
export function payoutSettings(tournament: Tournament): PayoutSettings {
  const saved = tournament.payout;
  const three = Array.isArray(saved?.threePlaces) ? saved.threePlaces : [];
  const two = Array.isArray(saved?.twoPlaces) ? saved.twoPlaces : [];
  return {
    entryFee: moneyNumber(saved?.entryFee, DEFAULT_PAYOUT_SETTINGS.entryFee),
    juniorFee: moneyNumber(saved?.juniorFee, DEFAULT_PAYOUT_SETTINGS.juniorFee),
    userFee: moneyNumber(saved?.userFee, DEFAULT_PAYOUT_SETTINGS.userFee),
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
  /** Money the class plays for. */
  pot: number;
  /** Dollars paid out to the places after rounding. */
  paidOut: number;
  places: PayoutPlace[];
  /** Money left in the pot after the rounded places are paid. */
  overage: number;
};

export type PayoutTotals = {
  collected: number;
  userFees: number;
  pot: number;
  paidOut: number;
  /** Overage from every class, as one pool for the whole tournament. */
  overage: number;
  adults: number;
  juniors: number;
  /** Adult fee minus junior fee, for each junior in the tournament. */
  juniorDifference: number;
  /** Overage that goes to the juniors first, up to the junior fee difference. */
  juniorShare: number;
  /** Overage left after the juniors, which goes to the club. */
  toClub: number;
};

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Round dollars to the nearest $5 or $10; 0 keeps cents. */
export function roundPayout(amount: number, step: number): number {
  if (!(step > 0)) return roundCents(amount);
  return Math.round(amount / step) * step;
}

/** One class's payout: its own entries, its own pot, its own places. */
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

  const entries = klass.entrants.length;
  const placeCount =
    entries === 0 ? 0 : entries >= PLACES_FROM_ENTRIES ? 3 : Math.min(2, entries);
  const step = settings.roundTo;

  // Percent shares for the places that take part of the pot. With 3 places,
  // 3rd place gets the entry fee back instead of a share.
  const pcts: number[] =
    placeCount === 3
      ? settings.threePlaces
      : placeCount === 2
        ? settings.twoPlaces
        : placeCount === 1
          ? [100]
          : [];
  const amounts = pcts.map((pct) =>
    Math.max(0, roundPayout((pot * Math.max(0, pct)) / 100, step)),
  );

  let entryBack = 0;
  if (placeCount === 3) {
    // "Their money back": the entry fee. A doubles team is two people, so both
    // fees come back. A class of juniors gets the junior fee back.
    const peoplePerEntry = doubles ? 2 : 1;
    const perPerson =
      flags.length > 0 && juniors === flags.length
        ? settings.juniorFee
        : settings.entryFee;
    entryBack = Math.max(0, roundPayout(perPerson * peoplePerEntry, step));
  }

  // Rounded payouts never pass the pot: trim the percent places from the last
  // one back, a whole step at a time, then the entry fee back if needed.
  const allAmounts = placeCount === 3 ? [...amounts, entryBack] : amounts;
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
    if (placeCount === 3) order.push(allAmounts.length - 1);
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

  const places: PayoutPlace[] = amounts.map((amount, index) => ({
    place: index + 1,
    pct: Math.max(0, pcts[index]),
    amount: roundCents(amount),
  }));
  if (placeCount === 3) {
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
  const overage = Math.max(0, roundCents(pot - paidOut));

  return {
    klass,
    entries,
    people: flags.length,
    adults,
    juniors,
    collected,
    userFees: roundCents(collected - pot),
    pot,
    paidOut,
    places,
    overage,
  };
}

/**
 * Whole-tournament totals. The overage from every class is one pool: it is
 * used first to bring the juniors up to the adult fee, then the rest goes to
 * the club.
 */
export function payoutTotals(
  results: ClassPayout[],
  settings: PayoutSettings,
): PayoutTotals {
  const sums = results.reduce(
    (sum, result) => ({
      collected: sum.collected + result.collected,
      userFees: sum.userFees + result.userFees,
      pot: sum.pot + result.pot,
      paidOut: sum.paidOut + result.paidOut,
      overage: sum.overage + result.overage,
      adults: sum.adults + result.adults,
      juniors: sum.juniors + result.juniors,
    }),
    {
      collected: 0,
      userFees: 0,
      pot: 0,
      paidOut: 0,
      overage: 0,
      adults: 0,
      juniors: 0,
    },
  );
  const overage = roundCents(sums.overage);
  const juniorPerPerson = Math.max(0, settings.entryFee - settings.juniorFee);
  const juniorDifference = roundCents(sums.juniors * juniorPerPerson);
  const juniorShare = roundCents(Math.min(overage, juniorDifference));
  const toClub = roundCents(overage - juniorShare);

  return {
    collected: roundCents(sums.collected),
    userFees: roundCents(sums.userFees),
    pot: roundCents(sums.pot),
    paidOut: roundCents(sums.paidOut),
    overage,
    adults: sums.adults,
    juniors: sums.juniors,
    juniorDifference,
    juniorShare,
    toClub,
  };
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
