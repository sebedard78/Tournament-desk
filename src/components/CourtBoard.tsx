import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { DisplayShell, PulsingDot, type ViewSize } from "@/components/ScoreViews";
import type { CourtBoard, CourtState } from "@/lib/courts";
import { courtStates, formatMatchup } from "@/lib/courts";
import { leaderScore } from "@/lib/eshoe";
import type { Match } from "@/lib/eshoe";
import { cn } from "@/lib/utils";

/** A small status flag: playing, up next, or out of games. */
function StatusPill({
  state,
  display,
}: {
  state: CourtState;
  display: boolean;
}) {
  const label =
    state.status === "live" ? "Live" : state.status === "final" ? "Final" : "Up next";

  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-2 uppercase tracking-[0.16em]",
        display ? "text-sm" : "text-[10px]",
        state.status === "live"
          ? "text-live"
          : state.status === "final"
            ? "text-muted-foreground"
            : "text-warm",
      )}
    >
      {state.status === "live" && <PulsingDot />}
      {label}
    </span>
  );
}

/** The two players already on the court, with their scores when we have them. */
function OnCourtNow({
  state,
  display,
}: {
  state: CourtState;
  display: boolean;
}) {
  const live = state.live;
  const leader = live ? leaderScore(live) : null;
  const names = state.current?.players ?? [];

  if (names.length === 0) {
    return (
      <p
        className={cn(
          "mt-2 text-muted-foreground",
          display ? "text-xl" : "text-sm",
        )}
      >
        {state.lastBegunGame === null
          ? "Nothing on this court yet."
          : "Between games."}
      </p>
    );
  }

  return (
    <ul className="mt-2 space-y-1">
      {names.map((name, index) => {
        const player = live?.players.find((entry) => entry.player === name);
        const isLeading =
          leader !== null && player !== undefined && player.score === leader;
        return (
          <li key={`${name}-${index}`} className="flex items-baseline justify-between gap-4">
            <span
              className={cn(
                "min-w-0 truncate",
                display ? "text-lg xl:text-xl" : "text-sm",
                isLeading ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {name}
            </span>
            {player && (
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  display ? "text-xl" : "text-base",
                  isLeading ? "text-warm" : "text-muted-foreground",
                )}
              >
                {player.score}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One court: the matchup it is up to, then who is on it right now. */
function CourtCard({ state, display }: { state: CourtState; display: boolean }) {
  return (
    <article
      className={cn(
        "flex flex-col border border-border/70 bg-card",
        display ? "h-full p-4 xl:p-5" : "p-5",
      )}
    >
      <header className="flex items-center justify-between gap-3">
        <h3
          className={cn(
            "font-light tracking-tight text-foreground tabular-nums",
            display ? "text-3xl xl:text-4xl" : "text-xl",
          )}
        >
          Court {state.court}
        </h3>
        <StatusPill state={state} display={display} />
      </header>

      <div
        className={cn(
          "border-t border-border/60 pt-4",
          display ? "mt-4 flex flex-1 flex-col justify-center" : "mt-5",
        )}
      >
        <p
          className={cn(
            "uppercase tracking-[0.18em] text-warm",
            display ? "text-sm" : "text-[10px]",
          )}
        >
          Up next
        </p>
        {state.next && state.nextGame !== null ? (
          <>
            <p
              className={cn(
                "mt-2 leading-tight text-foreground",
                display ? "text-2xl xl:text-3xl" : "text-lg",
              )}
            >
              {formatMatchup(state.next)}
            </p>
            <p
              className={cn(
                "mt-1.5 uppercase tracking-[0.16em] text-muted-foreground tabular-nums",
                display ? "text-sm" : "text-[10px]",
              )}
            >
              Game {state.nextGame}
            </p>
          </>
        ) : (
          <p
            className={cn(
              "mt-2 text-muted-foreground",
              display ? "text-2xl" : "text-base",
            )}
          >
            {state.status === "live"
              ? "Last game for this court."
              : "No further games."}
          </p>
        )}
      </div>

      <div className={cn("border-t border-border/60 pt-4", display ? "mt-4" : "mt-5")}>
        <p
          className={cn(
            "uppercase tracking-[0.18em] text-muted-foreground",
            display ? "text-sm" : "text-[10px]",
          )}
        >
          {state.currentGame === null ? "On court" : `On court · Game ${state.currentGame}`}
        </p>
        <OnCourtNow state={state} display={display} />
      </div>
    </article>
  );
}

/** Every court for a class, in court order. */
export function CourtBoardGrid({
  board,
  live,
  size = "panel",
}: {
  board: CourtBoard | null;
  live: Match[];
  size?: ViewSize;
}) {
  const display = size === "display";
  const states = board ? courtStates(board, live) : [];
  // The full-window display knows its ceiling — four courts per class — so it
  // lays them out as one row of equal columns that stretches edge to edge.
  const columns = Math.min(Math.max(states.length, 1), 4);

  return (
    <div
      className={cn(
        "grid",
        display
          ? "h-full gap-3 xl:gap-4"
          : "gap-4 sm:grid-cols-2 lg:grid-cols-3",
      )}
      style={
        display ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined
      }
    >
      {states.map((state, index) => (
        <motion.div
          key={state.court}
          className={display ? "h-full" : undefined}
          initial={{ opacity: 0, y: display ? 10 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.3) }}
        >
          <CourtCard state={state} display={display} />
        </motion.div>
      ))}
    </div>
  );
}

/** One class's board as the display shows it. */
export type DisplayBoard = { classLabel: string; board: CourtBoard };

/** Breathing room left under the fitted block, in pixels. */
const FIT_BOTTOM_GUTTER_PX = 8;

/**
 * Squeeze everything onto one screen: the block is measured after render and
 * scaled down (never up) until it fits the space between the header and the
 * bottom of the viewport, so a display with no mouse never needs to scroll no
 * matter how many classes are playing.
 */
function FittedToScreen({ children }: { children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const outer = outerRef.current;
    const content = contentRef.current;
    if (!outer || !content) return;

    const measure = () => {
      const top = outer.getBoundingClientRect().top;
      const main = outer.closest("main");
      const below = main
        ? Number.parseFloat(getComputedStyle(main).paddingBottom)
        : 0;
      const available = window.innerHeight - top - below - FIT_BOTTOM_GUTTER_PX;
      if (available <= 0) return;
      outer.style.height = `${available}px`;
      // Transforms do not affect layout, so this cannot loop with the observer.
      setScale(Math.min(1, available / content.scrollHeight));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div ref={outerRef} className="overflow-hidden">
      <div
        ref={contentRef}
        className="h-full"
        style={{ transform: `scale(${scale})`, transformOrigin: "top center" }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * `/courts?event=…&view=display` — every class, on a big screen.
 *
 * The display has no mouse and no scroll: up to four classes of up to four
 * courts are laid out edge to edge — one row per class — stretched to claim
 * the whole viewport, with a last-resort scale-down if a tall slate still
 * overflows. Every court is visible at once.
 */
export function CourtsDisplay({
  eventId,
  eventName,
  boards,
  loading,
  live,
  error,
}: {
  eventId: number;
  eventName: string | null;
  boards: DisplayBoard[];
  loading: boolean;
  live: Match[];
  error: string | null;
}) {
  return (
    <DisplayShell
      eventId={eventId}
      eyebrow={eventName ?? `Event ${eventId}`}
      footer={null}
      full
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className="text-xs uppercase tracking-[0.24em] text-warm">
          Event {eventId} · All classes
        </p>
        {error && (
          <p className="border border-border/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {error}
          </p>
        )}
      </div>

      <div className="mt-3">
        <FittedToScreen>
          {boards.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-center text-lg text-muted-foreground">
                {loading
                  ? "Loading court assignments…"
                  : "No court assignments have been published for this event yet."}
              </p>
            </div>
          ) : (
            <div className="flex h-full flex-col gap-4">
              {boards.map(({ classLabel, board }) => (
                <section
                  key={board.eventClassId}
                  className="flex min-h-0 flex-1 gap-5 border-t border-border/60 pt-4 first:border-t-0 first:pt-0"
                >
                  <div className="flex w-32 shrink-0 flex-col justify-center gap-1.5 xl:w-44">
                    <p className="text-2xl uppercase tracking-[0.14em] text-warm xl:text-3xl">
                      {classLabel ? `Class ${classLabel}` : "Class"}
                    </p>
                    <p className="text-sm uppercase tracking-[0.14em] text-muted-foreground tabular-nums">
                      {board.courts.length}{" "}
                      {board.courts.length === 1 ? "court" : "courts"}
                    </p>
                    <p className="text-sm uppercase tracking-[0.14em] text-muted-foreground tabular-nums">
                      Game {board.inProgressGame ?? "—"} of {board.totalGames}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <CourtBoardGrid board={board} live={live} size="display" />
                  </div>
                </section>
              ))}
            </div>
          )}
        </FittedToScreen>
      </div>
    </DisplayShell>
  );
}
