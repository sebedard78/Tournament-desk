/**
 * The payout calculator: entry fees in, places paid out.
 *
 * Every class plays for its own money. The entry fees of the people in one
 * class make that class's payout pot, after the user fee is taken from each
 * person's entry fee. A class with 6 or more entries pays 3 places; a class
 * with fewer than 6 pays 2 places (one entry pays 1 place).
 */
import {
  isDoubles,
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
  threePlaces: [50, 30, 20],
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

/** The payout settings a tournament has, with the defaults filled in. */
export function payoutSettings(tournament: Tournament): PayoutSettings {
  const saved = tournament.payout;
  const three = Array.isArray(saved?.threePlaces) ? saved.threePlaces : [];
  const two = Array.isArray(saved?.twoPlaces) ? saved.twoPlaces : [];
  return {
    entryFee: moneyNumber(saved?.entryFee, DEFAULT_PAYOUT_SETTINGS.entryFee),
    juniorFee: moneyNumber(saved?.juniorFee, DEFAULT_PAYOUT_SETTINGS.juniorFee),
    userFee: moneyNumber(saved?.userFee, DEFAULT_PAYOUT_SETTINGS.userFee),
    threePlaces: [
      pctNumber(three[0], DEFAULT_PAYOUT_SETTINGS.threePlaces[0]),
      pctNumber(three[1], DEFAULT_PAYOUT_SETTINGS.threePlaces[1]),
      pctNumber(three[2], DEFAULT_PAYOUT_SETTINGS.threePlaces[2]),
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
  /** Percent of the class pot this place takes. */
  pct: number;
  /** Dollars paid to this place. */
  amount: number;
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
  /** Money paid out to the places. */
  pot: number;
  places: PayoutPlace[];
};

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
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
  const pcts: number[] =
    placeCount === 3
      ? settings.threePlaces
      : placeCount === 2
        ? settings.twoPlaces
        : placeCount === 1
          ? [100]
          : [];

  const places: PayoutPlace[] = [];
  let left = pot;
  pcts.forEach((pct, index) => {
    const last = index === pcts.length - 1;
    const share = (pot * Math.max(0, pct)) / 100;
    const amount = last
      ? Math.max(0, left)
      : Math.min(Math.max(0, left), roundCents(share));
    left -= amount;
    places.push({
      place: index + 1,
      pct: Math.max(0, pct),
      amount: roundCents(amount),
    });
  });

  return {
    klass,
    entries,
    people: flags.length,
    adults,
    juniors,
    collected,
    userFees: roundCents(collected - pot),
    pot,
    places,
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
