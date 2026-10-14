import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAction } from "convex/react";
import { Link, useSearchParams } from "react-router";
import { ArrowUpRight, Maximize2 } from "lucide-react";
import { EventBrowser } from "@/components/EventBrowser";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  GameDisplay,
  LeaderboardDisplay,
  LeaderboardTables,
  MatchScoreboard,
  PulsingDot,
} from "@/components/ScoreViews";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/convex/_generated/api";
import {
  DEFAULT_EVENT_ID,
  REFRESH_SECONDS,
  gameNumbers,
  groupMatches,
  leaderScore,
  matchLabel,
  sourceUrl,
} from "@/lib/eshoe";
import type { EventInfo, GameRow, LeaderboardSection, Match } from "@/lib/eshoe";
import { cn } from "@/lib/utils";

const EMPTY_ROWS: GameRow[] = [];

/** What the score feed last produced for one event + class pairing. */
type Feed = {
  eventId: number;
  eventClassId: number;
  rows: GameRow[];
  error: string | null;
};

/** What the slow-moving event lookup last produced for one event. */
type Info = { eventId: number; value: EventInfo | null };

/** What we know about an event's standings. */
type LeaderboardState = {
  eventId: number;
  sections: LeaderboardSection[];
  error: string | null;
};

function MatchCard({ match, onPop }: { match: Match; onPop: () => void }) {
  const leader = leaderScore(match);

  return (
    <button
      type="button"
      onClick={onPop}
      className="group w-full border border-border/70 bg-card p-5 text-left transition-colors hover:border-foreground/45 hover:bg-muted/40"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
          {matchLabel(match)}
        </span>
        <Maximize2 className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      <div className="mt-4 divide-y divide-border/60">
        {match.players.map((player, index) => {
          const isLeading = leader !== null && player.score === leader;
          return (
            <div
              key={`${player.player}-${index}`}
              className="flex items-center justify-between gap-4 py-2.5"
            >
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-lg",
                    isLeading ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {player.player}
                </span>
                {/* eShoe only reports shoes/ringers while a game is live. */}
                {(player.shoes > 0 || player.rgrs > 0) && (
                  <span className="mt-1 block uppercase tabular-nums text-xs tracking-[0.14em] text-muted-foreground">
                    Shoes {player.shoes} · Rgrs {player.rgrs}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "text-4xl leading-none tabular-nums",
                  isLeading ? "text-warm" : "text-muted-foreground",
                )}
              >
                {player.score}
              </span>
            </div>
          );
        })}
      </div>
    </button>
  );
}

export default function Scoreboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const fetchGames = useAction(api.eshoe.games);
  const fetchEventInfo = useAction(api.eshoe.eventInfo);
  const fetchLeaderboard = useAction(api.eshoe.leaderboard);

  const eventId = Number(searchParams.get("event")) || DEFAULT_EVENT_ID;
  const eventClassId = Number(searchParams.get("class")) || 0;
  const view = searchParams.get("view");
  const requestedClassLabel = searchParams.get("classLabel") ?? "";
  const requestedGame = Number(searchParams.get("game")) || 0;
  const requestedCourt = Number(searchParams.get("court")) || 0;

  const [feed, setFeed] = useState<Feed | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);
  const [gameFilter, setGameFilter] = useState<number | null>(null);
  const [poppedKey, setPoppedKey] = useState<string | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardState | null>(null);
  const [classFilter, setClassFilter] = useState<{ eventId: number; query: string }>({
    eventId,
    query: "",
  });
  const [detachBlocked, setDetachBlocked] = useState<string | null>(null);

  // Standings are wanted by the in-page dialog and by a display window.
  const wantsLeaderboard = leaderboardOpen || view === "leaderboard";

  // Class names and the event title barely move, so they poll slowly.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const value = await fetchEventInfo({ eventId });
        if (!cancelled) setInfo({ eventId, value });
      } catch {
        // The games feed surfaces real connectivity problems; a slow title is
        // not worth interrupting anyone over.
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [eventId, fetchEventInfo]);

  // Scores: refresh on a short cycle, never stacking requests, and never
  // polling a tab nobody is looking at. A standings-only window skips this
  // entirely so a second screen costs one request, not two.
  useEffect(() => {
    if (view === "leaderboard") return;

    let cancelled = false;
    let inFlight = false;
    let seconds = REFRESH_SECONDS;

    const refresh = async (force = false) => {
      if (inFlight) return;
      if (!force && document.hidden) return;
      inFlight = true;
      try {
        const result = await fetchGames({ eventId, eventClassId });
        if (cancelled) return;

        const requestedIn = (rows: GameRow[]) =>
          rows.some(
            (row) =>
              row.classLabel === requestedClassLabel &&
              row.game === requestedGame &&
              row.court === requestedCourt,
          );

        setFeed((previous) => {
          const fresh: Feed = {
            eventId,
            eventClassId,
            rows: result.rows,
            error: null,
          };
          if (
            view !== "game" ||
            !previous ||
            previous.eventId !== eventId ||
            previous.eventClassId !== eventClassId
          ) {
            return fresh;
          }
          // A window dedicated to one match must not go blank the moment that
          // match finishes and drops off eShoe's in-progress feed.
          if (requestedIn(previous.rows) && !requestedIn(result.rows)) {
            return { ...previous, error: null };
          }
          return fresh;
        });
      } catch {
        if (cancelled) return;
        setFeed((previous) =>
          previous && previous.eventId === eventId && previous.eventClassId === eventClassId
            ? { ...previous, error: "Could not reach eShoe — retrying." }
            : {
                eventId,
                eventClassId,
                rows: EMPTY_ROWS,
                error: "Could not reach eShoe — retrying.",
              },
        );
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
  }, [
    eventId,
    eventClassId,
    fetchGames,
    view,
    requestedClassLabel,
    requestedGame,
    requestedCourt,
  ]);

  // Standings are only worth fetching while someone is actually reading them.
  useEffect(() => {
    if (!wantsLeaderboard) return;

    let cancelled = false;
    let inFlight = false;

    const load = async (force = false) => {
      if (inFlight) return;
      if (!force && document.hidden) return;
      inFlight = true;
      try {
        const result = await fetchLeaderboard({ eventId });
        if (cancelled) return;
        setLeaderboard({ eventId, sections: result.sections, error: null });
      } catch {
        if (cancelled) return;
        setLeaderboard((previous) =>
          previous && previous.eventId === eventId
            ? { ...previous, error: "Could not load the leaderboard." }
            : {
                eventId,
                sections: [],
                error: "Could not load the leaderboard.",
              },
        );
      } finally {
        inFlight = false;
      }
    };

    void load(true);
    const timer = window.setInterval(() => void load(), REFRESH_SECONDS * 1000);

    const onVisibility = () => {
      if (!document.hidden) void load(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [wantsLeaderboard, eventId, fetchLeaderboard]);

  // Everything below is derived, so switching event or class simply falls out
  // of the data instead of needing a reset pass.
  const currentFeed =
    feed && feed.eventId === eventId && feed.eventClassId === eventClassId ? feed : null;
  const rows = currentFeed?.rows ?? EMPTY_ROWS;
  const hasLoaded = currentFeed !== null;
  const feedError = currentFeed?.error ?? null;
  const eventInfo = info && info.eventId === eventId ? info.value : null;
  const currentLeaderboard =
    leaderboard && leaderboard.eventId === eventId ? leaderboard : null;

  const matches = useMemo(() => groupMatches(rows), [rows]);
  const numbers = useMemo(() => gameNumbers(rows), [rows]);
  const activeGameFilter =
    gameFilter !== null && numbers.includes(gameFilter) ? gameFilter : null;
  const visible = useMemo(
    () =>
      activeGameFilter === null
        ? matches
        : matches.filter((match) => match.game === activeGameFilter),
    [matches, activeGameFilter],
  );
  const popped = poppedKey ? (matches.find((match) => match.key === poppedKey) ?? null) : null;

  const classOptions = useMemo<{ id: number; name: string; playAt?: string }[]>(
    () => [{ id: 0, name: "Live now" }, ...(eventInfo?.classes ?? [])],
    [eventInfo],
  );

  // Some events run 60+ classes. Scope the filter to its event so a leftover
  // search can never hide the classes of the event you moved on to.
  const classQuery = classFilter.eventId === eventId ? classFilter.query : "";
  const filteredClassOptions = useMemo(() => {
    const needle = classQuery.trim().toLowerCase();
    if (!needle) return classOptions;
    const kept = classOptions.filter(
      (option) => option.id === 0 || option.name.toLowerCase().includes(needle),
    );
    const active = classOptions.find((option) => option.id === eventClassId);
    if (active && !kept.some((option) => option.id === active.id)) kept.push(active);
    return kept;
  }, [classOptions, classQuery, eventClassId]);
  const noClassMatches =
    classQuery.trim() !== "" &&
    !filteredClassOptions.some((option) => option.id !== 0);

  const notFound = Boolean(
    eventInfo && eventInfo.name === null && eventInfo.classes.length === 0,
  );

  const goToEvent = (id: number) => {
    if (id === eventId) return;
    // A class id belongs to one event only, so never carry it across.
    const next = new URLSearchParams(searchParams);
    next.set("event", String(id));
    next.delete("class");
    setSearchParams(next, { replace: false });
    setPoppedKey(null);
    setGameFilter(null);
  };

  const submitEventId = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get("eventId");
    const parsed = Number.parseInt(String(raw ?? "").trim(), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    goToEvent(parsed);
  };

  const chooseClass = (id: number) => {
    const next = new URLSearchParams(searchParams);
    if (id === 0) next.delete("class");
    else next.set("class", String(id));
    setSearchParams(next, { replace: true });
    setPoppedKey(null);
    setGameFilter(null);
  };

  const chooseEvent = (id: number) => {
    setBrowserOpen(false);
    goToEvent(id);
  };

  /** Peel a view out into a real window so it can sit on another display. */
  const openInWindow = (params: URLSearchParams) => {
    const url = `${window.location.origin}/scoreboard?${params.toString()}`;
    let opened: Window | null = null;
    try {
      opened = window.open(url, "_blank", "popup=yes,width=1240,height=860");
    } catch {
      opened = null;
    }
    setDetachBlocked(opened ? null : url);
    if (opened) {
      setLeaderboardOpen(false);
      setPoppedKey(null);
    }
  };

  const detachGame = (match: Match) => {
    const params = new URLSearchParams();
    params.set("event", String(eventId));
    if (eventClassId !== 0) params.set("class", String(eventClassId));
    params.set("view", "game");
    params.set("classLabel", match.classLabel);
    params.set("game", String(match.game));
    params.set("court", String(match.court));
    openInWindow(params);
  };

  const detachLeaderboard = () => {
    const params = new URLSearchParams();
    params.set("event", String(eventId));
    if (eventClassId !== 0) params.set("class", String(eventClassId));
    params.set("view", "leaderboard");
    openInWindow(params);
  };

  // Standalone windows: one game or the whole leaderboard, no chrome.
  if (view === "leaderboard") {
    return (
      <LeaderboardDisplay
        eventId={eventId}
        eventName={eventInfo?.name ?? null}
        sections={currentLeaderboard ? currentLeaderboard.sections : null}
        error={currentLeaderboard?.error ?? null}
      />
    );
  }

  if (view === "game") {
    const match =
      matches.find(
        (candidate) =>
          candidate.classLabel === requestedClassLabel &&
          candidate.game === requestedGame &&
          candidate.court === requestedCourt,
      ) ?? null;

    return (
      <GameDisplay
        eventId={eventId}
        eventName={eventInfo?.name ?? null}
        match={match}
        classLabel={requestedClassLabel}
        game={requestedGame}
        court={requestedCourt}
        ready={hasLoaded}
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
            Live horseshoe scoreboard
          </span>

          <div className="ml-auto flex items-center gap-4">
            <Link
              to={`/courts?event=${eventId}`}
              className="hidden text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground sm:inline"
            >
              Court assignments
            </Link>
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
                    (hasLoaded ? `Event ${eventId}` : "Loading event…"))}
              </h1>
              <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
                ID {eventId}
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
                onClick={() => {
                  setDetachBlocked(null);
                  setLeaderboardOpen(true);
                }}
                className="border border-border/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
              >
                Leaderboard
              </button>

              <button
                type="button"
                onClick={() => setBrowserOpen(true)}
                className="border border-border/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
              >
                Browse events
              </button>

              <a
                href={sourceUrl(eventId, eventClassId)}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center gap-1 pb-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
              >
                Source
                <ArrowUpRight className="size-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
            </div>
          </div>
        </section>

        {/* Class selection */}
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Class
            </p>
            {classOptions.length > 12 && (
              <input
                value={classQuery}
                onChange={(changeEvent) =>
                  setClassFilter({ eventId, query: changeEvent.target.value })
                }
                placeholder="Filter classes"
                aria-label="Filter classes"
                className="w-44 max-w-[50%] border-b border-border/70 bg-transparent pb-1 text-right text-[12px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-foreground"
              />
            )}
          </div>
          <div className="mt-3 flex gap-1 overflow-x-auto rounded-lg bg-muted/70 p-1">
            {filteredClassOptions.map((option) => (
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
            {noClassMatches && (
              <p className="px-3 py-1.5 text-[12px] whitespace-nowrap text-muted-foreground">
                No classes match.
              </p>
            )}
          </div>
        </section>

        {/* Game selection — only worth showing when there is a choice */}
        {numbers.length > 1 && (
          <section className="mt-6 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Game
            </span>
            <button
              type="button"
              onClick={() => setGameFilter(null)}
              className={cn(
                "h-7 rounded-full border px-3 text-[12px] transition-colors",
                activeGameFilter === null
                  ? "border-warm bg-warm text-background"
                  : "border-border/70 text-muted-foreground hover:border-foreground/50 hover:text-foreground",
              )}
            >
              All
            </button>
            {numbers.map((number) => (
              <button
                key={number}
                type="button"
                onClick={() => setGameFilter(number)}
                className={cn(
                  "h-7 rounded-full border px-3 text-[12px] tabular-nums transition-colors",
                  activeGameFilter === number
                    ? "border-warm bg-warm text-background"
                    : "border-border/70 text-muted-foreground hover:border-foreground/50 hover:text-foreground",
                )}
              >
                {number}
              </button>
            ))}
          </section>
        )}

        {/* Stale scores + a warning beat a blank board, so keep both visible. */}
        {feedError && rows.length > 0 && (
          <p className="mt-8 border border-border/70 px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {feedError}
          </p>
        )}

        {/* Scoreboard */}
        <section className="mt-9">
          <div className="flex items-baseline justify-between gap-4 border-b border-border/70 pb-3">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              {activeGameFilter === null ? "All games" : `Game ${activeGameFilter}`}
            </p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
              {visible.length} {visible.length === 1 ? "game" : "games"}
            </p>
          </div>

          {notFound ? (
            <EmptyPanel
              title={`Event ${eventId} is not on eShoe.`}
              detail="Check the id, or pick an event from the list."
              actionLabel="Browse events"
              onAction={() => setBrowserOpen(true)}
            />
          ) : !hasLoaded ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="h-36 animate-pulse border border-border/70 bg-muted/40"
                />
              ))}
            </div>
          ) : rows.length === 0 && feedError ? (
            <EmptyPanel
              title="The connection to eShoe dropped."
              detail={`Scores refresh automatically every ${REFRESH_SECONDS} seconds.`}
            />
          ) : visible.length === 0 ? (
            <EmptyPanel
              title={
                eventClassId === 0
                  ? "No games are in progress right now."
                  : "Nothing is being played for this class right now."
              }
              detail={
                eventClassId === 0
                  ? "Choose a class above to see every game it has played."
                  : "Pick another class, or choose a different event."
              }
            />
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((match) => (
                <MatchCard
                  key={match.key}
                  match={match}
                  onPop={() => {
                    setDetachBlocked(null);
                    setPoppedKey(match.key);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="mt-auto border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[11px] uppercase tracking-[0.18em] text-muted-foreground sm:px-8">
          <span>Ringer · Live horseshoe scoreboard</span>
          <a
            href="https://www.nhpa-eshoe.com"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-foreground"
          >
            Scores from NHPA eShoe
          </a>
        </div>
      </footer>

      {/* Popped-out game */}
      <Dialog
        open={popped !== null}
        onOpenChange={(open) => {
          if (!open) setPoppedKey(null);
        }}
      >
        <DialogContent className="gap-0 border-border/70 p-0 shadow-none sm:max-w-2xl">
          {popped && (
            <div className="p-6 sm:p-9">
              <DialogHeader className="sm:text-left">
                <p className="text-[11px] uppercase tracking-[0.18em] text-warm">
                  {matchLabel(popped)}
                </p>
                <DialogTitle className="mt-2 text-2xl font-light tracking-tight sm:text-3xl">
                  {popped.players.map((player) => player.player).join(" vs ")}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Live score for {matchLabel(popped)}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-7">
                <MatchScoreboard match={popped} />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                <span className="flex items-center gap-2 text-live tabular-nums">
                  <PulsingDot />
                  Live · refreshes every {REFRESH_SECONDS}s
                </span>
                <span className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => detachGame(popped)}
                    className="transition-colors hover:text-foreground"
                  >
                    Open in window
                  </button>
                  <a
                    href={sourceUrl(eventId, eventClassId)}
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-foreground"
                  >
                    Source
                  </a>
                </span>
              </div>
              {detachBlocked && <DetachFallback url={detachBlocked} />}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Leaderboard */}
      <Dialog open={leaderboardOpen} onOpenChange={setLeaderboardOpen}>
        <DialogContent className="gap-0 border-border/70 p-0 shadow-none sm:max-w-3xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="sm:text-left">
              <DialogTitle className="text-xl font-light tracking-tight">
                Leaderboard
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                {eventInfo?.name
                  ? `${eventInfo.name} · event ${eventId}`
                  : `Event ${eventId}`}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6 max-h-[58vh] overflow-y-auto pr-1">
              {currentLeaderboard === null ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Loading standings…
                </p>
              ) : currentLeaderboard.sections.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No standings have been published for this event yet.
                </p>
              ) : (
                <LeaderboardTables sections={currentLeaderboard.sections} />
              )}
            </div>

            {currentLeaderboard?.error && (
              <p className="mt-5 border border-border/70 px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                {currentLeaderboard.error}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              <span className="flex items-center gap-2 text-live tabular-nums">
                <PulsingDot />
                Live · refreshes every {REFRESH_SECONDS}s
              </span>
              <span className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={detachLeaderboard}
                  className="transition-colors hover:text-foreground"
                >
                  Open in window
                </button>
                <a
                  href={`https://www.nhpa-eshoe.com/api/EventLeaderBoard/${eventId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-foreground"
                >
                  Source
                </a>
              </span>
            </div>
            {detachBlocked && <DetachFallback url={detachBlocked} />}
          </div>
        </DialogContent>
      </Dialog>

      {/* Event picker */}
      <Dialog open={browserOpen} onOpenChange={setBrowserOpen}>
        <DialogContent className="gap-0 border-border/70 p-0 shadow-none sm:max-w-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="sm:text-left">
              <DialogTitle className="text-xl font-light tracking-tight">
                Browse events
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Pick an event to load its scoreboard.
              </DialogDescription>
            </DialogHeader>
            <EventBrowser
              onSelect={chooseEvent}
              selectedEventId={eventId}
              className="mt-6 max-h-[55vh] overflow-y-auto pr-1"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Shown when a popup blocker or the preview's sandbox eats the new window. */
function DetachFallback({ url }: { url: string }) {
  return (
    <div className="mt-4 border border-border/70 px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
        The new window was blocked
      </p>
      <input
        readOnly
        value={url}
        aria-label="Link to this view"
        onFocus={(event) => event.currentTarget.select()}
        className="mt-2 w-full bg-transparent text-xs text-foreground outline-none"
      />
      <p className="mt-1.5 text-[11px] text-muted-foreground/80">
        Copy it into a window on the display you want.
      </p>
    </div>
  );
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
