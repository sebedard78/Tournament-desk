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
                display ? "text-xl sm:text-2xl" : "text-sm",
                isLeading ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {name}
            </span>
            {player && (
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  display ? "text-2xl" : "text-base",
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
        display ? "p-6 sm:p-7" : "p-5",
      )}
    >
      <header className="flex items-center justify-between gap-3">
        <h3
          className={cn(
            "font-light tracking-tight text-foreground tabular-nums",
            display ? "text-3xl sm:text-4xl" : "text-xl",
          )}
        >
          Court {state.court}
        </h3>
        <StatusPill state={state} display={display} />
      </header>

      <div className="mt-5 border-t border-border/60 pt-4">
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
                display ? "text-3xl sm:text-4xl" : "text-lg",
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

      <div className="mt-5 border-t border-border/60 pt-4">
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

  return (
    <div
      className={cn(
        "grid gap-4",
        display ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3",
      )}
    >
      {states.map((state, index) => (
        <motion.div
          key={state.court}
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

/** `/courts?event=…&class=…&view=display` — the board alone, on a big screen. */
export function CourtsDisplay({
  eventId,
  eventName,
  classLabel,
  board,
  live,
  error,
}: {
  eventId: number;
  eventName: string | null;
  classLabel: string;
  board: CourtBoard | null;
  live: Match[];
  error: string | null;
}) {
  return (
    <DisplayShell
      eventId={eventId}
      eyebrow={eventName ?? `Event ${eventId}`}
      footer={classLabel ? `Court assignments · Class ${classLabel}` : "Court assignments"}
    >
      <p className="text-xs uppercase tracking-[0.24em] text-warm">
        Class {classLabel || "—"} · Event {eventId}
      </p>
      <h1 className="mt-5 text-5xl font-light tracking-tight sm:text-6xl">
        Up next
      </h1>

      {board !== null && board.courts.length > 0 && (
        <p className="mt-3 text-sm uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
          {board.courts.length} {board.courts.length === 1 ? "court" : "courts"} · Game{" "}
          {board.inProgressGame ?? "—"} of {board.totalGames}
        </p>
      )}

      <div className="mt-10">
        {board === null ? (
          <p className="py-16 text-center text-lg text-muted-foreground">
            Loading court assignments…
          </p>
        ) : board.courts.length === 0 ? (
          <p className="py-16 text-center text-lg text-muted-foreground">
            No court assignments have been posted for this class yet.
          </p>
        ) : (
          <CourtBoardGrid board={board} live={live} size="display" />
        )}
      </div>

      {error && (
        <p className="mt-8 border border-border/70 px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          {error}
        </p>
      )}
    </DisplayShell>
  );
}
