import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PLACES_FROM_ENTRIES,
  money,
  payoutSettings,
  payoutTournament,
  type ClassPayout,
} from "@/lib/payouts";
import {
  isDoubles,
  newId,
  type ExpenseItem,
  type PayoutRound,
  type PayoutSettings,
  type Tournament,
} from "@/lib/tournament";
import { cn } from "@/lib/utils";
import { Plus, Printer, Trash2 } from "lucide-react";

const PLACE_LABELS = ["1st", "2nd", "3rd"];

function expenseTotal(items: ExpenseItem[]): number {
  return (
    Math.round(items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100
  );
}

function cleanNumber(text: string): number {
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) return 0;
  return number;
}

function pctSum(list: number[]): number {
  return list.reduce((sum, pct) => sum + pct, 0);
}

function roundFromText(text: string): PayoutRound {
  const number = Number(text);
  return number === 10 ? 10 : number === 5 ? 5 : 0;
}

function PayoutCard({
  result,
  settings,
}: {
  result: ClassPayout;
  settings: PayoutSettings;
}) {
  const {
    klass,
    entries,
    people,
    adults,
    juniors,
    collected,
    userFees,
    pot,
    expenseShare,
    juniorTopUp,
    sizeTopUp,
    sponsorShare,
    classPrize,
    poolIn,
    poolShare,
    prizePool,
    paidOut,
    places,
    overage,
  } = result;
  const doubles = isDoubles(klass);
  const restSponsorShare = Math.max(
    0,
    Math.round((sponsorShare - juniorTopUp - sizeTopUp) * 100) / 100,
  );
  const noun = doubles
    ? entries === 1
      ? "team"
      : "teams"
    : entries === 1
      ? "entry"
      : "entries";
  const feeLine = [
    adults > 0
      ? `${adults} adult${adults === 1 ? "" : "s"} × ${money(settings.entryFee)}`
      : "",
    juniors > 0
      ? `${juniors} junior${juniors === 1 ? "" : "s"} × ${money(settings.juniorFee)}`
      : "",
  ]
    .filter(Boolean)
    .join(" + ");

  return (
    <div className="border border-border/70 bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium">
          Class {klass.name || "—"}
          {klass.className && klass.className !== klass.name
            ? ` — ${klass.className}`
            : ""}
        </h4>
        <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          {entries} {noun} · {places.length} place
          {places.length === 1 ? "" : "s"}
        </span>
      </div>

      {entries === 0 ? (
        <p className="mt-2 text-[13px] text-muted-foreground">
          No entries in this class yet.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {doubles ? `${people} players: ` : ""}
            {feeLine || "No entry fee set."}
          </p>

          <dl className="mt-3 grid grid-cols-3 gap-2 border-y border-border/70 py-2 text-[13px]">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Entry fees
              </dt>
              <dd className="tabular-nums">{money(collected)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                User fees
              </dt>
              <dd className="tabular-nums">{money(userFees)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Payout pot
              </dt>
              <dd className="font-medium tabular-nums">{money(pot)}</dd>
            </div>
          </dl>

          {(expenseShare > 0 ||
            sponsorShare > 0 ||
            poolIn > 0 ||
            poolShare > 0) && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-border/70 py-2 text-[13px]">
              {expenseShare > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Expenses share</dt>
                  <dd className="tabular-nums">−{money(expenseShare)}</dd>
                </div>
              )}
              {juniorTopUp > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">
                    Junior top-up (sponsor)
                  </dt>
                  <dd className="tabular-nums">+{money(juniorTopUp)}</dd>
                </div>
              )}
              {sizeTopUp > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">
                    Size top-up (sponsor)
                  </dt>
                  <dd className="tabular-nums">+{money(sizeTopUp)}</dd>
                </div>
              )}
              {restSponsorShare > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Sponsor share</dt>
                  <dd className="tabular-nums">+{money(restSponsorShare)}</dd>
                </div>
              )}
              {(expenseShare > 0 || sponsorShare > 0) && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Class prize money</dt>
                  <dd className="font-medium tabular-nums">
                    {money(classPrize)}
                  </dd>
                </div>
              )}
              {poolIn > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">To overage pool</dt>
                  <dd className="tabular-nums">−{money(poolIn)}</dd>
                </div>
              )}
              {poolShare > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Overage share</dt>
                  <dd className="tabular-nums">+{money(poolShare)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Prize money</dt>
                <dd className="font-medium tabular-nums">
                  {money(prizePool)}
                </dd>
              </div>
            </dl>
          )}

          <ul className="mt-2 divide-y divide-border/60">
            {places.map((place) => (
              <li
                key={place.place}
                className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
              >
                <span>
                  {PLACE_LABELS[place.place - 1] ?? `${place.place}th`} place{" "}
                  <span className="text-[11px] text-muted-foreground">
                    {place.entryBack ? "(entry fee back)" : `(${place.pct}%)`}
                  </span>
                </span>
                <span className="font-medium tabular-nums">
                  {money(place.amount)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border/70 pt-2 text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Paid out</dt>
              <dd className="tabular-nums">{money(paidOut)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Overage</dt>
              <dd className="tabular-nums">{money(overage)}</dd>
            </div>
          </dl>

          <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
            {entries >= PLACES_FROM_ENTRIES
              ? sponsorShare > 0
                ? `${PLACES_FROM_ENTRIES} or more entries pay 3 places; with sponsor money 3rd place gets its entry-fee-back share of the whole prize pool, up to the share left after 1st and 2nd.`
                : `${PLACES_FROM_ENTRIES} or more entries pay 3 places; 3rd gets the entry fee back.`
              : entries === 1
                ? "One entry pays 1 place."
                : `Under ${PLACES_FROM_ENTRIES} entries pay 2 places.`}
            {settings.roundTo > 0
              ? ` Payouts rounded to the nearest $${settings.roundTo}.`
              : " No rounding."}
            {poolIn > 0 || poolShare > 0
              ? " Rounding overage goes to the pool; money left after the payouts goes to the club, but sponsor money never goes to the club."
              : ""}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The payout calculator.
 *
 * Setup asks for the entry fees, the rounding and the payout split; below it
 * every class shows the money its own entries make and what each place is
 * paid, with the tournament overage shared across the classes that have a
 * junior in it, then the rest to the club.
 */
export function PayoutsPanel({
  tournament,
  onChange,
  onPrint,
}: {
  tournament: Tournament;
  onChange: (changes: Partial<Tournament>) => void;
  onPrint: () => void;
}) {
  const settings = payoutSettings(tournament);
  const save = (changes: Partial<PayoutSettings>) =>
    onChange({ payout: { ...settings, ...changes } });

  const { results, totals } = payoutTournament(tournament.classes, settings);
  const expenseItems = settings.expenseItems ?? [];
  const saveExpenses = (next: ExpenseItem[]) =>
    save({ expenseItems: next, expenses: expenseTotal(next) });
  const addExpense = () =>
    saveExpenses([...expenseItems, { id: newId(), label: "", amount: 0 }]);
  const changeExpense = (id: string, changes: Partial<ExpenseItem>) =>
    saveExpenses(
      expenseItems.map((item) =>
        item.id === id ? { ...item, ...changes } : item,
      ),
    );
  const removeExpense = (id: string) =>
    saveExpenses(expenseItems.filter((item) => item.id !== id));

  const twoSum = pctSum(settings.twoPlaces);

  const splitInput = (
    which: "threePlaces" | "twoPlaces",
    index: number,
    label: string,
  ) => {
    const list = settings[which] as number[];
    return (
      <div key={`${which}-${index}`} className="space-y-1">
        <span className="text-[11px] text-muted-foreground">{label} %</span>
        <Input
          type="number"
          min={0}
          max={100}
          step={1}
          value={list[index] ?? 0}
          onChange={(event) => {
            const next = list.map((pct, at) =>
              at === index ? Math.min(100, cleanNumber(event.target.value)) : pct,
            );
            save(
              which === "threePlaces"
                ? { threePlaces: [next[0], next[1]] }
                : { twoPlaces: [next[0], next[1]] },
            );
          }}
          aria-label={
            which === "threePlaces"
              ? `3 places, ${label} place percent`
              : `2 places, ${label} place percent`
          }
        />
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">
            Payout calculator
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Set the entry fees first. Each class pays out its own entry fees: a
            class with {PLACES_FROM_ENTRIES} or more entries pays 3 places, and
            a class with fewer pays 2 places. Expenses for the whole tournament
            come out of the entry money first, and sponsor money is added; both
            are divided across the classes by their entry money.             Payouts are
            rounded to the nearest $5 or $10; with no sponsor money 3rd place
            gets the entry fee back. Sponsor money first brings each junior up
            to the adult fee, then brings classes of the same size even with
            each other, and what is left is shared equally per player. When a
            class gets sponsor money, 3rd place gets the same share of its
            prize pool that the entry fee back is of the prize with no sponsor
            money, up to the share left after 1st and 2nd. The overage from
            every class is one pool: it goes to the
            classes that have a junior in it, to bring their juniors up to the
            adult fee, then the rest goes to the club. Sponsor money never goes
            to the club.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onPrint}>
          <Printer className="size-3.5" />
          Print payout report
        </Button>
      </div>

      <section className="border border-border/70 bg-card p-4">
        <h3 className="text-sm font-medium tracking-tight">Setup</h3>

        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="payout-entry">Entry fee ($)</Label>
            <Input
              id="payout-entry"
              type="number"
              min={0}
              step={1}
              value={settings.entryFee}
              onChange={(event) =>
                save({ entryFee: cleanNumber(event.target.value) })
              }
            />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Per person.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payout-junior">Junior entry fee ($)</Label>
            <Input
              id="payout-junior"
              type="number"
              min={0}
              step={1}
              value={settings.juniorFee}
              onChange={(event) =>
                save({ juniorFee: cleanNumber(event.target.value) })
              }
            />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Per junior or cadet. Taken from the player&apos;s division.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payout-user">User fee per entry ($)</Label>
            <Input
              id="payout-user"
              type="number"
              min={0}
              step={1}
              value={settings.userFee}
              onChange={(event) =>
                save({ userFee: cleanNumber(event.target.value) })
              }
            />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Taken from each person&apos;s entry fee before the payout. Enter
              0 when there is none.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payout-round">Round payouts</Label>
            <Select
              value={String(settings.roundTo)}
              onValueChange={(value) => save({ roundTo: roundFromText(value) })}
            >
              <SelectTrigger id="payout-round">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">Nearest $10</SelectItem>
                <SelectItem value="5">Nearest $5</SelectItem>
                <SelectItem value="0">No rounding</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[11px] leading-4 text-muted-foreground">
              Each place is rounded down if the total would pass the pot.
            </p>
          </div>
        </div>

        <h3 className="mt-6 text-sm font-medium tracking-tight">
          Whole tournament
        </h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="payout-sponsor">Sponsor money ($)</Label>
            <Input
              id="payout-sponsor"
              type="number"
              min={0}
              step={1}
              value={settings.sponsor}
              onChange={(event) =>
                save({ sponsor: cleanNumber(event.target.value) })
              }
            />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Given to the whole tournament. First it brings each junior up to
              the adult fee, then it makes classes of the same size even with
              each other. What is left is shared equally per player. Sponsor
              money never goes to the club.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <Label>Expenses (itemized)</Label>
              <span className="text-[13px] tabular-nums">
                Total {money(settings.expenses)}
              </span>
            </div>
            {expenseItems.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                No expenses entered.
              </p>
            ) : (
              <ul className="space-y-2">
                {expenseItems.map((item, index) => (
                  <li key={item.id} className="flex items-center gap-2">
                    <Input
                      id={`payout-expense-label-${index}`}
                      value={item.label}
                      onChange={(event) =>
                        changeExpense(item.id, { label: event.target.value })
                      }
                      placeholder={`Expense ${index + 1}, e.g. Hall rent`}
                      aria-label={`Expense ${index + 1} name`}
                      className="min-w-0 flex-1"
                    />
                    <Input
                      id={`payout-expense-amount-${index}`}
                      type="number"
                      min={0}
                      step={1}
                      value={item.amount}
                      onChange={(event) =>
                        changeExpense(item.id, {
                          amount: cleanNumber(event.target.value),
                        })
                      }
                      aria-label={`Expense ${index + 1} amount`}
                      className="w-24"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => removeExpense(item.id)}
                      aria-label={`Remove expense ${item.label.trim() || index + 1}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addExpense}
            >
              <Plus className="size-3.5" />
              Add expense
            </Button>
            <p className="text-[11px] leading-4 text-muted-foreground">
              Each item comes out of the entry money for the whole tournament
              before the prize pool is divided across the classes. Each class
              carries a share by its entry money.
            </p>
          </div>
        </div>

        <h3 className="mt-6 text-sm font-medium tracking-tight">
          Payout split
        </h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>3 places: {PLACES_FROM_ENTRIES} or more entries</Label>
            <div className="grid grid-cols-2 gap-2">
              {PLACE_LABELS.slice(0, 2).map((label, index) =>
                splitInput("threePlaces", index, label),
              )}
            </div>
            <p className="text-[11px] leading-4 text-muted-foreground">
              Percent of the class pot for 1st and 2nd. 3rd place gets the
              entry fee back; a doubles team gets both fees back.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>
              2 places: under {PLACES_FROM_ENTRIES} entries
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {PLACE_LABELS.slice(0, 2).map((label, index) =>
                splitInput("twoPlaces", index, label),
              )}
            </div>
            <p
              className={cn(
                "text-[11px] leading-4",
                twoSum === 100 ? "text-muted-foreground" : "text-warm",
              )}
            >
              Adds up to {twoSum}%
              {twoSum === 100 ? "." : ". Set it to 100%."}
            </p>
          </div>
        </div>

        <p className="mt-4 text-[11px] leading-4 text-muted-foreground">
          In doubles, each partner pays an entry fee and a team is one entry
          for the place count. Anything left after rounding in any class goes
          into one tournament overage pool.
        </p>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-base font-medium tracking-tight">
            Class payouts
          </h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Each class uses its own entries and pays its own places.
          </p>
        </div>

        {results.length === 0 ? (
          <div className="border border-dashed border-border/70 px-5 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No classes in this tournament yet.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {results.map((result) => (
              <PayoutCard
                key={result.klass.id}
                result={result}
                settings={settings}
              />
            ))}
          </div>
        )}

        <section className="border border-border/70 bg-card p-4">
          <h3 className="text-sm font-medium tracking-tight">
            Tournament money
          </h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Sponsor money is added to the whole tournament. Expenses come out
            of the entry money before the prize pool is divided across the
            classes. Sponsor money first brings each junior up to the adult
            fee, then makes classes of the same size even with each other, and
            what is left is shared equally per player. Sponsor money never goes
            to the club.
          </p>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Entry fees
              </dt>
              <dd className="tabular-nums">{money(totals.collected)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                User fees
              </dt>
              <dd className="tabular-nums">{money(totals.userFees)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Entry money
              </dt>
              <dd className="tabular-nums">{money(totals.pot)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Sponsor
              </dt>
              <dd className="tabular-nums">
                {totals.sponsor > 0 ? "+" : ""}
                {money(totals.sponsor)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Expenses
              </dt>
              <dd className="tabular-nums">
                {totals.expensesTaken > 0 ? "−" : ""}
                {money(totals.expensesTaken)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Prize pool
              </dt>
              <dd className="font-medium tabular-nums">
                {money(totals.prizeMoney)}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
            {totals.expenses > totals.expensesTaken
              ? `Expenses are ${money(totals.expenses)}, more than the entry money. Only ${money(totals.expensesTaken)} comes out of the entry money.`
              : totals.sponsor === 0 && totals.expenses === 0
                ? "No sponsor money or expenses entered; the prize pool is the entry money."
                : `Prize pool: ${money(totals.pot)} entry money + ${money(totals.sponsor)} sponsor − ${money(totals.expensesTaken)} expenses.`}
          </p>
        </section>

        <section className="border border-border/70 bg-card p-4">
          <h3 className="text-sm font-medium tracking-tight">
            Tournament overage
          </h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            The overage from every class is one pool. It goes to the classes
            that have a junior in it, to bring their juniors up to the adult
            fee or close to it. What is left goes to the club, but sponsor
            money never goes to the club.
          </p>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Overage (all classes)
              </dt>
              <dd className="font-medium tabular-nums">
                {money(totals.overage)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Junior fee difference
              </dt>
              <dd className="tabular-nums">
                {money(totals.juniorDifference)}
              </dd>
              <dd className="text-[11px] text-muted-foreground">
                {totals.juniors} junior{totals.juniors === 1 ? "" : "s"} in{" "}
                {totals.juniorClasses} class
                {totals.juniorClasses === 1 ? "" : "es"} ×{" "}
                {money(Math.max(0, settings.entryFee - settings.juniorFee))}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                To junior classes
              </dt>
              <dd className="font-medium tabular-nums">
                {money(totals.toJuniors)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                Paid out from the share
              </dt>
              <dd className="tabular-nums">{money(totals.extraPaid)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                To club
              </dt>
              <dd className="font-medium tabular-nums">
                {money(totals.toClub)}
              </dd>
            </div>
            {totals.sponsorNotPaid > 0 && (
              <div>
                <dt className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  Sponsor not paid out
                </dt>
                <dd className="font-medium tabular-nums">
                  {money(totals.sponsorNotPaid)}
                </dd>
                <dd className="text-[11px] text-muted-foreground">
                  Does not go to the club.
                </dd>
              </div>
            )}
          </dl>

          <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
            {totals.overage === 0
              ? "There is no overage yet."
              : totals.juniorClasses === 0
                ? "No class has a junior, so the whole overage goes to the club."
                : totals.juniorDifference === 0
                  ? "The junior fee is not lower than the adult fee, so the whole overage goes to the club."
                  : totals.toJuniors < totals.overage
                    ? "The classes with juniors are brought up to the adult fee; the rest goes to the club."
                    : totals.extraPaid < totals.toJuniors
                      ? `The overage is shared across the classes with juniors. Payouts are rounded, so ${money(totals.toJuniors - totals.extraPaid)} stays unspent and goes to the club.`
                      : "The overage is shared across the classes with juniors."}
            {totals.sponsorNotPaid > 0
              ? ` ${money(totals.sponsorNotPaid)} of sponsor money is left after rounding and does not go to the club.`
              : ""}
          </p>
        </section>
      </section>
    </div>
  );
}
