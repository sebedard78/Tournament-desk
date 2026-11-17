import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import { ArrowUpRight, Loader2, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { EventPage, EventSummary } from "@/lib/eshoe";
import { cn } from "@/lib/utils";

/** A settled search: which query it answers, plus what came back. */
type Snapshot = EventPage & { query: string; error: boolean };

/**
 * Searchable list of eShoe events.
 *
 * Used both on the landing page (to jump into a scoreboard) and inside the
 * scoreboard itself (to switch events without typing an id). Results for the
 * previous query stay on screen while the next one loads, so the list never
 * blanks out mid-keystroke.
 */
export function EventBrowser({
  onSelect,
  selectedEventId,
  className,
}: {
  onSelect: (eventId: number) => void;
  /** Renders the currently loaded event with a filled background. */
  selectedEventId?: number;
  className?: string;
}) {
  const listEvents = useAction(api.eshoe.listEvents);

  const [query, setQuery] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void listEvents({ page: 1, filter: query.trim() || undefined })
          .then((page) => {
            if (!cancelled) setSnapshot({ ...page, query, error: false });
          })
          .catch(() => {
            if (!cancelled) {
              setSnapshot({ events: [], page: 1, hasMore: false, query, error: true });
            }
          });
      },
      query.trim() ? 300 : 0,
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, listEvents]);

  const current = snapshot && snapshot.query === query ? snapshot : null;
  const events: EventSummary[] = snapshot?.events ?? [];
  const loading = current === null;
  const failed = current?.error ?? false;
  const hasMore = current?.hasMore ?? false;

  const loadMore = async () => {
    if (loadingMore || current === null) return;
    setLoadingMore(true);
    try {
      const page = await listEvents({
        page: current.page + 1,
        filter: query.trim() || undefined,
      });
      setSnapshot((previous) => {
        if (!previous || previous.query !== query) return previous;
        const seen = new Set(previous.events.map((event) => event.id));
        return {
          ...page,
          query,
          error: false,
          events: [
            ...previous.events,
            // Annotated because `useAction` is typed against the generated API,
            // which this workspace does not have; the handler returns EventPage.
            ...page.events.filter((event: EventSummary) => !seen.has(event.id)),
          ],
        };
      });
    } catch {
      setSnapshot((previous) => (previous ? { ...previous, error: true } : previous));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className={className}>
      <div className="flex items-center gap-3 border-b border-border/70 pb-2.5 transition-colors focus-within:border-foreground/60">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by event, city or charter"
          aria-label="Search events"
          className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
        {loading && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
      </div>

      {failed && events.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Could not reach eShoe. Try again in a moment.
        </p>
      ) : (
        <>
          <ul className="mt-1 divide-y divide-border/60">
            {events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => onSelect(event.id)}
                  className={cn(
                    "group flex w-full items-center gap-4 px-1 py-3.5 text-left transition-colors hover:bg-muted/60",
                    selectedEventId === event.id && "bg-muted/70",
                  )}
                >
                  <span className="w-[4.75rem] shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {event.date}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">
                      {event.name}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                      {[event.city, event.charter].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-[11px] uppercase tracking-[0.12em] text-muted-foreground sm:block">
                    {event.status}
                  </span>
                  <span className="w-16 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                    {event.id}
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </button>
              </li>
            ))}
          </ul>

          {current !== null && !current.error && events.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No events match that search.
            </p>
          )}

          {hasMore && (
            <button
              type="button"
              onClick={() => void loadMore()}
              className="mt-5 w-full border border-border/70 py-2.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
            >
              {loadingMore ? "Loading…" : "Load more events"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
