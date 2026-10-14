import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  LEADERBOARD_ROTATE_SECONDS,
  REFRESH_SECONDS,
  leaderScore,
  matchLabel,
  sourceUrl,
} from "@/lib/eshoe";
import type { LeaderboardSection, Match } from "@/lib/eshoe";
import { cn } from "@/lib/utils";

/** Scales a panel from the in-page pop-out to a full window on a second screen. */
export type ViewSize = "panel" | "display";

/** How fast a too-tall leaderboard glides down, in pixels per second. */
const GLIDE_PX_PER_SECOND = 80;

export function PulsingDot() {
  return (
    <span className="relative flex size-1.5">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-70" />
      <span className="relative inline-flex size-1.5 rounded-full bg-live" />
    </span>
  );
}

/** Head-to-head score for a single match. */
export function MatchScoreboard({
  match,
  size = "panel",
}: {
  match: Match;
  size?: ViewSize;
}) {
  const leader = leaderScore(match);

  return (
    <div className="divide-y divide-border/60 border-y border-border/60">
      {match.players.map((player, index) => {
        const isLeading = leader !== null && player.score === leader;
        return (
          <div
            key={`${player.player}-${index}`}
            className={cn(
              "flex items-center justify-between gap-6",
              size === "display" ? "py-7 sm:py-9" : "py-5",
            )}
          >
            <div className="min-w-0">
              <p
                className={cn(
                  "truncate",
                  size === "display"
                    ? "text-3xl sm:text-5xl"
                    : "text-xl sm:text-2xl",
                  isLeading ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {player.player}
              </p>
              {(player.shoes > 0 || player.rgrs > 0) && (
                <p
                  className={cn(
                    "uppercase text-muted-foreground/80 tabular-nums",
                    size === "display"
                      ? "mt-3 text-lg tracking-[0.16em]"
                      : "mt-1.5 text-xs tracking-[0.14em]",
                  )}
                >
                  Shoes {player.shoes} · Rgrs {player.rgrs}
                </p>
              )}
            </div>
            <p
              className={cn(
                "leading-none font-light tabular-nums",
                size === "display"
                  ? "text-8xl sm:text-9xl"
                  : "text-6xl sm:text-7xl",
                isLeading ? "text-warm" : "text-muted-foreground",
              )}
            >
              {player.score}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** The standings table for a single class. */
function ClassStandings({
  section,
  display,
}: {
  section: LeaderboardSection;
  display: boolean;
}) {
  return (
    <section>
      <p
        className={cn(
          "uppercase tracking-[0.18em] text-warm",
          display ? "text-xl" : "text-xs",
        )}
      >
        {section.name || `Class ${section.code}`}
      </p>

      {section.rows.length === 0 ? (
        <p
          className={cn(
            "text-muted-foreground",
            display ? "mt-4 text-xl" : "mt-3 text-base",
          )}
        >
          No results yet.
        </p>
      ) : (
        <div className={display ? "mt-4 overflow-x-auto" : "mt-3 overflow-x-auto"}>
          <table
            className={cn(
              "w-full whitespace-nowrap",
              display ? "text-2xl" : "text-base",
            )}
          >
            <thead>
              <tr
                className={cn(
                  "border-b border-border/70 uppercase tracking-[0.12em] text-muted-foreground",
                  display ? "text-lg" : "text-[11px]",
                )}
              >
                <th className="py-2 pr-3 text-left font-normal">#</th>
                <th className="py-2 pr-3 text-left font-normal">Player</th>
                <th className="py-2 pr-3 text-left font-normal">St</th>
                <th className="py-2 pr-3 text-right font-normal">Won</th>
                <th className="py-2 pr-3 text-right font-normal">Lost</th>
                <th className="py-2 text-right font-normal">Rgr%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {section.rows.map((row, rowIndex) => (
                <tr key={`${row.player}-${rowIndex}`}>
                  <td
                    className={cn(
                      "pr-3 text-muted-foreground tabular-nums",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.rank}.
                  </td>
                  <td
                    className={cn(
                      "pr-3 text-foreground",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.player}
                  </td>
                  <td
                    className={cn(
                      "pr-3 text-muted-foreground",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.state || "—"}
                  </td>
                  <td
                    className={cn(
                      "pr-3 text-right text-muted-foreground tabular-nums",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.won.toFixed(1)}
                  </td>
                  <td
                    className={cn(
                      "pr-3 text-right text-muted-foreground tabular-nums",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.lost.toFixed(1)}
                  </td>
                  <td
                    className={cn(
                      "text-right text-foreground tabular-nums",
                      display ? "py-4" : "py-3",
                    )}
                  >
                    {row.rgrPct === null ? "—" : row.rgrPct.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * The event's standings, one class at a time. When several classes have
 * results posted, the view rotates through them on its own so a live
 * display never needs a scroll; the chips below jump straight to a class.
 */
export function LeaderboardTables({
  sections,
  size = "panel",
}: {
  sections: LeaderboardSection[];
  size?: ViewSize;
}) {
  const display = size === "display";
  const count = sections.length;
  const [index, setIndex] = useState(0);
  const active = count > 0 ? Math.min(index, count - 1) : 0;
  const takenOverRef = useRef(false);

  // Rotate on a timer. Because the effect re-schedules whenever `active`
  // changes, every flip — automatic or a manual jump — earns a full dwell.
  useEffect(() => {
    if (count <= 1) return;
    const timer = setInterval(() => {
      setIndex((current) => (Math.min(current, count - 1) + 1) % count);
    }, LEADERBOARD_ROTATE_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [active, count]);

  // A wheel or touch from the operator means they want to drive; let them.
  useEffect(() => {
    if (!display) return;
    const takeOver = () => {
      takenOverRef.current = true;
    };
    window.addEventListener("wheel", takeOver, { passive: true });
    window.addEventListener("touchstart", takeOver, { passive: true });
    return () => {
      window.removeEventListener("wheel", takeOver);
      window.removeEventListener("touchstart", takeOver);
    };
  }, [display]);

  // Bigger text can make a crowded class taller than the screen. Glide down
  // it so every row passes by without anyone touching the page.
  useEffect(() => {
    if (!display || takenOverRef.current) return;
    const overflow =
      document.documentElement.scrollHeight - window.innerHeight;
    if (overflow <= 16) return;

    window.scrollTo(0, 0);
    const duration = (overflow / GLIDE_PX_PER_SECOND) * 1000;
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min((now - startedAt) / duration, 1);
      window.scrollTo(0, overflow * progress);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, display]);

  if (count === 0) return null;

  const section = sections[active];

  return (
    <div className="space-y-7">
      <div
        key={`${active}-${section.code}-${section.name}`}
        className="animate-in fade-in-0 slide-in-from-bottom-2 duration-500"
      >
        <ClassStandings section={section} display={display} />
      </div>

      {count > 1 && (
        <nav
          aria-label="Leaderboard classes"
          className="flex flex-wrap items-center gap-2"
        >
          {sections.map((entry, entryIndex) => (
            <button
              key={`${entry.code}-${entry.name}-${entryIndex}`}
              type="button"
              onClick={() => setIndex(entryIndex)}
              className={cn(
                "border uppercase tracking-[0.14em] transition-colors",
                display
                  ? "px-4 py-2 text-base"
                  : "px-3 py-1.5 text-xs",
                entryIndex === active
                  ? "border-warm bg-warm text-background"
                  : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {entry.name || `Class ${entry.code}`}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Chrome shared by the full-window views: no controls, just the numbers. */
export function DisplayShell({
  eventId,
  eyebrow,
  footer,
  children,
}: {
  eventId: number;
  eyebrow: string;
  footer: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-5 sm:px-10">
          <Link
            to="/"
            className="text-[13px] font-medium uppercase tracking-[0.34em] text-foreground"
          >
            Ringer
          </Link>
          <span className="text-sm uppercase tracking-[0.18em] text-muted-foreground">
            {eyebrow}
          </span>
          <span className="ml-auto flex items-center gap-3">
            <span className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-live tabular-nums">
              <PulsingDot />
              Refreshes every {REFRESH_SECONDS}s
            </span>
            <ThemeToggle />
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-9 sm:px-10 sm:py-12">
        {children}
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-5 text-xs uppercase tracking-[0.16em] text-muted-foreground sm:px-10">
          <span>{footer}</span>
          <a
            href={sourceUrl(eventId)}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-foreground"
          >
            Source
          </a>
        </div>
      </footer>
    </div>
  );
}

/** `/scoreboard?event=…&view=leaderboard` — standings for a whole event. */
export function LeaderboardDisplay({
  eventId,
  eventName,
  sections,
  error,
}: {
  eventId: number;
  eventName: string | null;
  sections: LeaderboardSection[] | null;
  error: string | null;
}) {
  return (
    <DisplayShell
      eventId={eventId}
      eyebrow={eventName ?? `Event ${eventId}`}
      footer="Leaderboard"
    >
      <p className="text-xs uppercase tracking-[0.24em] text-warm">
        Event {eventId}
      </p>
      <h1 className="mt-5 text-5xl font-light tracking-tight sm:text-6xl">
        Leaderboard
      </h1>

      {sections !== null && sections.length > 1 && (
        <p className="mt-3 text-sm uppercase tracking-[0.18em] text-muted-foreground">
          Rotates through {sections.length} classes · every {LEADERBOARD_ROTATE_SECONDS}s
        </p>
      )}

      <div className="mt-10">
        {sections === null ? (
          <p className="py-16 text-center text-lg text-muted-foreground">
            Loading standings…
          </p>
        ) : sections.length === 0 ? (
          <p className="py-16 text-center text-lg text-muted-foreground">
            No standings have been published for this event yet.
          </p>
        ) : (
          <LeaderboardTables sections={sections} size="display" />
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

/** `/scoreboard?event=…&view=game&classLabel=A&game=5&court=1` — one match. */
export function GameDisplay({
  eventId,
  eventName,
  match,
  classLabel,
  game,
  court,
  ready,
}: {
  eventId: number;
  eventName: string | null;
  match: Match | null;
  classLabel: string;
  game: number;
  court: number;
  ready: boolean;
}) {
  const wanted = describeGame(classLabel, game, court);

  return (
    <DisplayShell
      eventId={eventId}
      eyebrow={eventName ?? `Event ${eventId}`}
      footer={match ? matchLabel(match) : wanted}
    >
      {!ready ? (
        <p className="py-20 text-center text-lg text-muted-foreground">
          Loading game…
        </p>
      ) : match === null ? (
        <div className="mx-auto max-w-2xl py-20 text-center">
          <p className="text-base text-foreground">That game is not on the board.</p>
          <p className="mt-3 text-sm text-muted-foreground">{wanted}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            It may have finished and dropped off the feed you were viewing.
          </p>
        </div>
      ) : (
        <div className="mx-auto max-w-4xl">
          <p className="text-xs uppercase tracking-[0.24em] text-warm">
            {matchLabel(match)}
          </p>
          <h1 className="mt-4 text-4xl font-light tracking-tight sm:text-5xl">
            {match.players.map((player) => player.player).join(" vs ")}
          </h1>
          <div className="mt-9">
            <MatchScoreboard match={match} size="display" />
          </div>
        </div>
      )}
    </DisplayShell>
  );
}

function describeGame(classLabel: string, game: number, court: number) {
  return [
    classLabel ? `Class ${classLabel}` : null,
    `Game ${game}`,
    `Court ${court}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
