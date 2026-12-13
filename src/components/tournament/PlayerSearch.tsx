import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  playerCard,
  searchPlayers,
  type PlayerCard,
  type PlayerHit,
} from "@/lib/eshoePlayers";

/**
 * Find a player in eShoe and enter them.
 *
 * Nothing is stored from eShoe except the id, name, division and entering
 * average, so there is no player profile to keep up to date: every search goes
 * to eShoe as it is typed.
 */
export function PlayerSearch({
  open,
  onOpenChange,
  entered,
  into,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Every player already entered, so the list can rule them out. */
  entered: number[];
  /** Where the alias takes them, for the dialog copy. */
  into: string;
  onAdd: (card: PlayerCard) => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlayerHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    // Every state change happens in the timer, not in the effect body: a short
    // query clears the list, a real one searches eShoe after the typing stops.
    const timer = window.setTimeout(async () => {
      setError(null);

      if (trimmed.length < 2) {
        setHits([]);
        setSearched(false);
        setSearching(false);
        return;
      }

      setSearching(true);
      try {
        const found = await searchPlayers(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setHits(found);
        setSearched(true);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Search failed");
        setHits([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, trimmed.length < 2 ? 0 : 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const add = async (hit: PlayerHit) => {
    setAdding(hit.id);
    try {
      const card = await playerCard(hit.id);
      onAdd(card);
      toast.success(`${card.name} entered`, {
        description: `Entering average ${card.entryPct.toFixed(2)}%.`,
      });
    } catch (caught) {
      toast.error("Could not read that player from eShoe", {
        description: caught instanceof Error ? caught.message : undefined,
      });
    } finally {
      setAdding(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="tracking-tight">Add players from eShoe</DialogTitle>
          <DialogDescription>
            Search by name, town or card number. The player is entered in{" "}
            {into} with the average eShoe has on file.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. Smith, Phoenix, 20052"
            className="pl-9"
          />
          {searching ? (
            <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          ) : null}
        </div>

        <div className="max-h-[46vh] overflow-y-auto">
          {error ? (
            <p className="px-1 py-6 text-sm text-destructive">{error}</p>
          ) : hits.length > 0 ? (
            <ul className="divide-y divide-border/70">
              {hits.map((hit) => {
                const already = entered.includes(hit.id);
                return (
                  <li
                    key={hit.id}
                    className="flex items-center gap-3 py-2.5 first:pt-0"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                      {hit.text}
                    </span>
                    {already ? (
                      <span className="flex items-center gap-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                        <Check className="size-3.5" /> Entered
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        disabled={adding !== null}
                        onClick={() => void add(hit)}
                      >
                        {adding === hit.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Plus className="size-3.5" />
                        )}
                        Add
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-1 py-6 text-sm text-muted-foreground">
              {query.trim().length < 2
                ? "Type at least two letters to search eShoe."
                : searched
                  ? "No player matches that search."
                  : "Searching eShoe…"}
            </p>
          )}
        </div>

        <p className="border-t border-border/70 pt-3 text-[11px] leading-5 text-muted-foreground">
          Only the eShoe id, name, division and entering average are kept. No
          address, phone or e-mail is copied into this app.
        </p>
      </DialogContent>
    </Dialog>
  );
}
