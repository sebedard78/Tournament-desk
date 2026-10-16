import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAction } from "convex/react";
import { Link, useSearchParams } from "react-router";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import type { DisplayBoard } from "@/components/CourtBoard";
import { CourtBoardGrid, CourtsDisplay } from "@/components/CourtBoard";
import { EventBrowser } from "@/components/EventBrowser";
import { PulsingDot } from "@/components/ScoreViews";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/convex/_generated/api";
import type { CourtBoard } from "@/lib/courts";
import {
  DEFAULT_EVENT_ID,
  REFRESH_SECONDS,
  groupMatches,
} from "@/lib/eshoe";
import type { EventInfo, GameRow } from "@/lib/eshoe";
import { cn } from "@/lib/utils";

const EMPTY_ROWS: GameRow[] = [];

/** What the slow-moving draw lookup last produced for one class. */
type DrawState = {
  eventId: number;
  eventClassId: number;
  value: CourtBoard | null;
  error: string | null;
};

/** One class's board in the all-classes display sweep. */
type ClassBoardSlot = {
  eventClassId: number;
  board: CourtBoard | null;
  error: string | null;
};

/** Everything the display's per-class draw lookups have produced so far. */
type AllBoards = {
  eventId: number;
  slots: ClassBoardSlot[];
};

/**
 * What the live score feed last produced.
 *
 * The feed is eShoe's own "games in progress" list for the whole event, so it
 * is not tied to a class: switching class reuses what is already on screen
 * instead of blanking the board.
 */
type LiveState = {
  eventId: number;
  rows: GameRow[];
  error: string | null;
};

/** What the event lookup last produced. */
type InfoState = { eventId: number; value: EventInfo | null };

/**
 * The court-assignment dashboard.
 *
 * Unlike the scoreboard, which answers "what is the score", this answers "where
 * do I go next": every court in a class, the matchup it is up to, and the live
 * score of the game on it right now.
 */
export default function Courts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const fetchEventInfo = useAction(api.eshoe.eventInfo);
  const fetchGames = useAction(api.eshoe.games);
  const fetchBoard = useAction(api.eshoe.courtBoard);

  const eventId = Number(searchParams.get("event")) || DEFAULT_EVENT_ID;
  const requestedClass = Number(searchParams.get("class")) || 0;
  const view = searchParams.get("view");

  const [info, setInfo] = useState<InfoState | null>(null);
  const [draw, setDraw] = useState<DrawState | null>(null);
  const [allBoards, setAllBoards] = useState<AllBoards | null>(null);
  const [live, setLive] = useState<LiveState | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [detachBlocked, setDetachBlocked] = useState<string | null>(null);

  // Event name + class list barely move, so they poll slowly.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const value = await fetchEventInfo({ eventId });
        if (!cancelled) setInfo({ eventId, value });
      } catch {
        // The board surfaces real connectivity problems; a slow title is not
        // worth interrupting anyone over.
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [eventId, fetchEventInfo]);

  const eventInfo = info && info.eventId === eventId ? info.value : null;
  const classes = eventInfo?.classes ?? [];
  // A stable key for the class list: the display sweeps every class's draw,
  // and this list is rebuilt (new array identity) on each slow event poll.
  const classIdsKey = classes.map((entry) => entry.id).join(",");
  // A class id in the URL is enough on its own, so a deep link to a board
  // renders without waiting on the slower event lookup.
  const eventClassId = requestedClass || classes[0]?.id || 0;
  const activeClass = classes.find((entry) => entry.id === eventClassId) ?? null;
  const notFound = Boolean(
    eventInfo && eventInfo.name === null && eventInfo.classes.length === 0,
  );

  // The draw is fixed for the day, so it only needs a lazy refresh. The
  // display fetches every class below, so it skips the single-class lookup.
  useEffect(() => {
    if (view === "display" || eventClassId === 0) return;

    let cancelled = false;
    let inFlight = false;

    const load = async (force = false) => {
      if (inFlight) return;
      if (!force && document.hidden) return;
      inFlight = true;
      try {
        const value = await fetchBoard({ eventId, eventClassId });
        if (!cancelled) setDraw({ eventId, eventClassId, value, error: null });
      } catch {
        if (!cancelled) {
          setDraw((previous) =>
            previous &&
            previous.eventId === eventId &&
            previous.eventClassId === eventClassId
              ? { ...previous, error: "Could not load the court draw — retrying." }
              : {
                  eventId,
                  eventClassId,
                  value: null,
                  error: "Could not load the court draw — retrying.",
                },
          );
        }
      } finally {
        inFlight = false;
      }
    };

    void load(true);
    const timer = window.setInterval(() => void load(), 30_000);

    const onVisibility = () => {
      if (!document.hidden) void load(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [view, eventId, eventClassId, fetchBoard]);

  // The display has no mouse and no class picker, so it carries every class
  // at once. Each class's draw costs an eShoe roster call plus one lookup per
  // entrant, so the sweep walks the classes two at a time on a lazy cycle —
  // courts are fixed for the day, so freshness matters far less than not
  // hammering the site the scoreboard shares.
  useEffect(() => {
    if (view !== "display" || classIdsKey === "") return;

    const ids = classIdsKey
      .split(",")
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (ids.length === 0) return;

    let cancelled = false;
    let inFlight = false;

    const loadAll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        for (let index = 0; index < ids.length; index += 2) {
          if (cancelled) return;
          await Promise.all(
            ids.slice(index, index + 2).map(async (classId) => {
              try {
                const value = await fetchBoard({ eventId, eventClassId: classId });
                if (!cancelled) {
                  setAllBoards((previous) =>
                    withSlot(previous, eventId, {
                      eventClassId: classId,
                      board: value,
                      error: null,
                    }),
                  );
                }
              } catch {
                if (!cancelled) {
                  setAllBoards((previous) =>
                    withSlot(previous, eventId, {
                      eventClassId: classId,
                      board: null,
                      error: "Could not load the court draw — retrying.",
                    }),
                  );
                }
              }
            }),
          );
        }
      } finally {
        inFlight = false;
      }
    };

    void loadAll();
    const timer = window.setInterval(() => void loadAll(), 60_000);

    const onVisibility = () => {
      if (!document.hidden) void loadAll();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [view, eventId, classIdsKey, fetchBoard]);

  // Live scores refresh on the short cycle the scoreboard already uses. The
  // full-window display wants them too, so it is not skipped here.
  //
  // The feed is asked for the whole event on purpose: a class-scoped request
  // answers with that class's entire schedule — every game, on every court, all
  // day — so "which game is on this court now" has to come from the list of
  // games actually being scored, which is what leaving the class off returns.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let seconds = REFRESH_SECONDS;

    const refresh = async (force = false) => {
      if (inFlight) return;
      if (!force && document.hidden) return;
      inFlight = true;
      try {
        const result = await fetchGames({ eventId, eventClassId: 0 });
        if (!cancelled) {
          setLive({ eventId, rows: result.rows, error: null });
        }
      } catch {
        if (!cancelled) {
          setLive((previous) =>
            previous && previous.eventId === eventId
              ? { ...previous, error: "Could not reach eShoe — retrying." }
              : {
                  eventId,
                  rows: EMPTY_ROWS,
                  error: "Could not reach eShoe — retrying.",
                },
          );
        }
      } finally {
        inFlight = false;
        if (!cancelled) setCountdown(seconds);
      }
    };

    void refresh(true);

    const ticker = window.setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        seconds = REFRESH_SECONDS;
        void refresh();
      }
      if (!cancelled) setCountdown(seconds);
    }, 1000);

    const onVisibility = () => {
      if (document.hidden) return;
      seconds = REFRESH_SECONDS;
      void refresh(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(ticker);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [eventId, fetchGames]);

  const board = draw && draw.eventId === eventId && draw.eventClassId === eventClassId
    ? draw.value
    : null;
  const drawerError =
    draw && draw.eventId === eventId && draw.eventClassId === eventClassId
      ? draw.error
      : null;
  const liveRows = live && live.eventId === eventId ? live.rows : EMPTY_ROWS;
  const liveError = live && live.eventId === eventId ? live.error : null;

  const liveMatches = useMemo(() => groupMatches(liveRows), [liveRows]);
  const loadingBoard = eventClassId !== 0 && board === null && drawerError === null;
  const classLabel = board?.classLabel || classCode(activeClass?.name);

  const goToEvent = (id: number) => {
    if (id === eventId) return;
    const next = new URLSearchParams(searchParams);
    next.set("event", String(id));
    next.delete("class");
    setSearchParams(next, { replace: false });
    setDraw(null);
    setLive(null);
  };

  const chooseClass = (id: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("class", String(id));
    setSearchParams(next, { replace: true });
  };

  const submitEventId = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get("eventId");
    const parsed = Number.parseInt(String(raw ?? "").trim(), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    goToEvent(parsed);
  };

  const openDisplay = () => {
    // No class in the link: the display carries every class at once.
    const params = new URLSearchParams();
    params.set("event", String(eventId));
    params.set("view", "display");
    const url = `${window.location.origin}/courts?${params.toString()}`;
    let opened: Window | null = null;
    try {
      opened = window.open(url, "_blank", "popup=yes,width=1400,height=900");
    } catch {
      opened = null;
    }
    setDetachBlocked(opened ? null : url);
  };

  if (view === "display") {
    const slots = allBoards?.eventId === eventId ? allBoards.slots : [];
    const slotById = new Map(slots.map((slot) => [slot.eventClassId, slot]));
    const shown: DisplayBoard[] = [];
    const counted = new Set<number>();

    // Class order comes from the event listing; anything it has not caught up
    // with yet still gets a section, at the end.
    for (const entry of classes) {
      counted.add(entry.id);
      const slot = slotById.get(entry.id);
      if (slot?.board && slot.board.courts.length > 0) {
        shown.push({
          classLabel: slot.board.classLabel || classCode(entry.name),
          board: slot.board,
        });
      }
    }
    for (const slot of slots) {
      if (counted.has(slot.eventClassId)) continue;
      if (slot.board && slot.board.courts.length > 0) {
        shown.push({
          classLabel: slot.board.classLabel || `#${slot.eventClassId}`,
          board: slot.board,
        });
      }
    }

    const slotError = slots.find((slot) => slot.error !== null)?.error ?? null;
    const stillLoading =
      classes.length === 0 ||
      (shown.length === 0 && slots.length < classes.length);

    return (
      <CourtsDisplay
        eventId={eventId}
        eventName={eventInfo?.name ?? null}
        boards={shown}
        loading={stillLoading}
        live={liveMatches}
        error={liveError ?? slotError}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4 sm:px-8">
          <Link
            to="/"
            className="text-[13px] font-medium uppercase tracking-[0.34em] text-foreground"
          >
            Ringer
          </Link>
          <span className="hidden text-[11px] uppercase tracking-[0.18em] text-muted-foreground md:inline">
            Court assignments · who is up next
          </span>

          <div className="ml-auto flex items-center gap-3">
            <span className="flex items-center gap-2">
              <PulsingDot />
              <span className="text-[11px] uppercase tracking-[0.18em] text-live tabular-nums">
                Live · {countdown}s
              </span>
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
        {/* Event identity + manual id entry */}
        <section className="pt-12 sm:pt-16">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            Event
          </p>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            <div className="min-w-0">
              <h1 className="text-3xl font-light tracking-tight text-foreground sm:text-4xl">
                {notFound
                  ? "Event not found"
                  : (eventInfo?.name ??
                    (eventInfo === null ? "Loading event…" : `Event ${eventId}`))}
              </h1>
              <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
                Event {eventId}
                {classLabel ? ` · Class ${classLabel}` : ""}
                {board ? ` · Game ${board.inProgressGame ?? "—"} of ${board.totalGames}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <form
                onSubmit={submitEventId}
                className="flex items-center gap-3 border-b border-border/70 pb-1.5 transition-colors focus-within:border-foreground/60"
              >
                <input
                  key={eventId}
                  name="eventId"
                  defaultValue={String(eventId)}
                  inputMode="numeric"
                  aria-label="Event ID"
                  placeholder="Event ID"
                  className="w-24 bg-transparent text-sm text-foreground outline-none tabular-nums placeholder:text-muted-foreground/70"
                />
                <button
                  type="submit"
                  className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
                >
                  Load
                </button>
              </form>

              <button
                type="button"
                onClick={openDisplay}
                className="flex items-center gap-2 border border-border/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
              >
                <RefreshCw className="size-3" />
                Open on a display
              </button>

              <button
                type="button"
                onClick={() => setBrowserOpen(true)}
                className="border border-border/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
              >
                Browse events
              </button>

              <Link
                to={`/scoreboard?event=${eventId}`}
                className="group flex items-center gap-1 pb-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
              >
                Scoreboard
                <ArrowUpRight className="size-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Class selection */}
        {classes.length > 0 && (
          <section className="mt-10">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Class
            </p>
            <div className="mt-3 flex gap-1 overflow-x-auto rounded-lg bg-muted/70 p-1">
              {classes.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  title={option.playAt || undefined}
                  onClick={() => chooseClass(option.id)}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1.5 text-[12px] whitespace-nowrap transition-colors",
                    option.id === eventClassId
                      ? "bg-warm text-background"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.name}
                </button>
              ))}
            </div>
          </section>
        )}

        {liveError && liveRows.length > 0 && (
          <p className="mt-8 border border-border/70 px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {liveError}
          </p>
        )}

        {/* Board */}
        <section className="mt-9">
          <div className="flex items-baseline justify-between gap-4 border-b border-border/70 pb-3">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              {classLabel ? `Class ${classLabel}` : "Courts"}
            </p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
              {board ? `${board.courts.length} courts` : ""}
            </p>
          </div>

          {notFound ? (
            <EmptyPanel
              title={`Event ${eventId} is not on eShoe.`}
              detail="Check the id, or pick an event from the list."
              actionLabel="Browse events"
              onAction={() => setBrowserOpen(true)}
            />
          ) : eventClassId === 0 ? (
            <div className="mt-8 flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading classes…
            </div>
          ) : loadingBoard ? (
            <div className="mt-8 flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading court assignments…
            </div>
          ) : board === null ? (
            <EmptyPanel
              title="The court draw could not be loaded."
              detail="eShoe may be busy. The board retries on its own every 30 seconds."
            />
          ) : board.courts.length === 0 ? (
            <EmptyPanel
              title="No courts are assigned for this class yet."
              detail={
                drawerError ??
                "Assignments appear here once the draw is published for the class."
              }
            />
          ) : (
            <>
              <div className="mt-6">
                <CourtBoardGrid board={board} live={liveMatches} />
              </div>
              <p className="mt-6 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                Up next shows the game after the one on court now. Courts take
                turns, so a court can sit a game out.
              </p>
            </>
          )}
        </section>
      </main>

      <footer className="mt-auto border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[11px] uppercase tracking-[0.18em] text-muted-foreground sm:px-8">
          <span>Ringer · Court assignments</span>
          <a
            href="https://www.nhpa-eshoe.com"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-foreground"
          >
            Assignments from NHPA eShoe
          </a>
        </div>
      </footer>

      <Dialog open={browserOpen} onOpenChange={setBrowserOpen}>
        <DialogContent className="gap-0 border-border/70 p-0 shadow-none sm:max-w-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="sm:text-left">
              <DialogTitle className="text-xl font-light tracking-tight">
                Browse events
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Pick an event to load its court assignments.
              </DialogDescription>
            </DialogHeader>
            <EventBrowser
              onSelect={(id) => {
                setBrowserOpen(false);
                goToEvent(id);
              }}
              selectedEventId={eventId}
              className="mt-6 max-h-[55vh] overflow-y-auto pr-1"
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={detachBlocked !== null}
        onOpenChange={(open) => {
          if (!open) setDetachBlocked(null);
        }}
      >
        <DialogContent className="gap-0 border-border/70 p-0 shadow-none sm:max-w-lg">
          <div className="p-6 sm:p-8">
            <DialogHeader className="sm:text-left">
              <DialogTitle className="text-lg font-light tracking-tight">
                The new window was blocked
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Copy this link into a window on the display you want.
              </DialogDescription>
            </DialogHeader>
            {detachBlocked && (
              <input
                readOnly
                value={detachBlocked}
                aria-label="Link to this display"
                onFocus={(event) => event.currentTarget.select()}
                className="mt-5 w-full border border-border/70 bg-transparent px-3 py-2 text-xs text-foreground outline-none"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Fold one class's result into the display's snapshot of every class. */
function withSlot(
  previous: AllBoards | null,
  eventId: number,
  slot: ClassBoardSlot,
): AllBoards {
  const slots =
    previous && previous.eventId === eventId ? [...previous.slots] : [];
  const index = slots.findIndex(
    (entry) => entry.eventClassId === slot.eventClassId,
  );
  if (index >= 0) slots[index] = slot;
  else slots.push(slot);
  return { eventId, slots };
}

/** "Class A" → "A"; the short code eShoe prints next to a class. */
function classCode(name: string | undefined) {
  if (!name) return "";
  return name.replace(/^class\s*/i, "").trim();
}

function EmptyPanel({
  title,
  detail,
  actionLabel,
  onAction,
}: {
  title: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mt-8 border border-dashed border-border/70 px-6 py-16 text-center">
      <p className="text-sm text-foreground">{title}</p>
      <p className="mt-2 text-xs text-muted-foreground">{detail}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-6 border border-border/70 px-4 py-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
