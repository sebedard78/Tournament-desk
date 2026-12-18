import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link } from "react-router";
import { Maximize2, RefreshCw } from "lucide-react";
import {
  abbreviatePlayer,
  leaderBoard,
  parseLeaderBoard,
  type LeaderClass,
} from "@/lib/leaderboard";
import { connectRealtime, type RealtimeStatus } from "@/lib/realtime";
import type { Tournament } from "@/lib/tournament";

/** Never put more than this many classes side by side. */
const MAX_COLS = 3;
/** The marquee speed, in pixels per second. */
const SCROLL_SPEED = 40;
/** The border of one class block, left and right, in pixels. */
const BLOCK_BORDER = 2;
/** Wait after a refresh ping so eShoe has the approved game. */
const PING_DELAY_MS = 2_000;

const roomFor = (eventId: string) => `desk:event:${eventId}`;

const message = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

/** Teams have no home state, so a doubles class gets no state column. */
const hasCharter = (entry: LeaderClass) =>
  entry.rows.some((row) => row.charter !== "");

function ClassTable({ entry, short }: { entry: LeaderClass; short: boolean }) {
  const charter = hasCharter(entry);

  return (
    <table className="lb-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Player / Team</th>
          {charter ? <th>St</th> : null}
          <th>Won</th>
          <th>Lost</th>
          <th>Rgr%</th>
        </tr>
      </thead>
      <tbody>
        {entry.rows.map((row) => (
          <tr key={`${entry.code}-${row.place}-${row.player}`}>
            <td className="num">{row.place}.</td>
            <td>{short ? abbreviatePlayer(row.player) : row.player}</td>
            {charter ? <td>{row.charter}</td> : null}
            <td className="num">{row.won.toFixed(1)}</td>
            <td className="num">{row.lost.toFixed(1)}</td>
            <td className="num">{row.ringerPct.toFixed(2)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The eShoe leaderboard for one tournament.
 *
 * It reads eShoe when it opens, when the screen comes back to the front, and
 * when Refresh is pressed. There is no timer: every read costs a site request.
 * The classes sit side by side — one, two or three across, as many as fit — and
 * a board taller than its window scrolls slowly on its own like a marquee.
 */
export function LeaderboardBoard({
  tournament,
  standalone = false,
}: {
  tournament: Tournament;
  standalone?: boolean;
}) {
  const eventId = tournament.eshoeEventId.trim();
  const [classes, setClasses] = useState<LeaderClass[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [round, setRound] = useState(0);
  const [live, setLive] = useState<RealtimeStatus>("connecting");
  const [popupBlocked, setPopupBlocked] = useState(false);

  // Chosen from the measured tables: how many classes fit across, and whether
  // long names need the short form ("J. Rossi").
  const [layout, setLayout] = useState({ cols: 1, short: false });
  // Set when the classes are taller than the screen: the board scrolls on its
  // own so a TV needs no one to scroll it.
  const [marquee, setMarquee] = useState<{
    shift: number;
    seconds: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!eventId) return;
    let stopped = false;
    let running = false;
    const controller = new AbortController();

    const tick = async () => {
      if (stopped || running) return;
      running = true;
      setLoading(true);
      try {
        const html = await leaderBoard(eventId, controller.signal);
        if (stopped) return;
        setClasses(parseLeaderBoard(html));
        setError(null);
        setUpdatedAt(new Date());
      } catch (failure) {
        if (stopped) return;
        if (failure instanceof DOMException && failure.name === "AbortError") return;
        setError(message(failure));
      } finally {
        running = false;
        if (!stopped) setLoading(false);
      }
    };

    const onVisible = () => {
      if (!stopped && document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    if (document.visibilityState === "visible") void tick();
    return () => {
      stopped = true;
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [eventId, round]);

  // The live ping. A game approved in eShoe makes the scoring site ping this
  // desk, and the leaderboard reads eShoe again about two seconds later. If
  // the browser is not signed in with Freebuff, the ticket route refuses it
  // and the standings stay as they were when the page last opened.
  useEffect(() => {
    if (!/^\d+$/.test(eventId)) return;

    let pingTimer: ReturnType<typeof setTimeout> | undefined;
    const connection = connectRealtime({
      room: roomFor(eventId),
      onStatus: setLive,
      onMessage(message) {
        if (message.type !== "broadcast" || message.event !== "refresh") {
          return;
        }
        if (pingTimer) clearTimeout(pingTimer);
        pingTimer = setTimeout(() => {
          pingTimer = undefined;
          if (document.visibilityState === "visible") {
            setRound((current) => current + 1);
          }
        }, PING_DELAY_MS);
      },
    });

    return () => {
      if (pingTimer) clearTimeout(pingTimer);
      connection.close();
    };
  }, [eventId]);

  // Pick the column count and the name form. Hidden copies of the tables give
  // every class's width on one line, so a class only takes a place in the row
  // when its widest name still fits without wrapping.
  useLayoutEffect(() => {
    if (!eventId || classes.length === 0) return;
    const viewport = viewportRef.current;
    const measure = measureRef.current;
    if (!viewport || !measure) return;

    const widthsIn = (name: "full" | "short") => {
      const set = measure.querySelector<HTMLElement>(`[data-names="${name}"]`);
      if (!set) return [];
      return Array.from(set.querySelectorAll("table")).map(
        (table) => table.getBoundingClientRect().width + BLOCK_BORDER,
      );
    };
    const fullWidths = widthsIn("full");
    const shortWidths = widthsIn("short");
    const widest = (widths: number[]) =>
      widths.reduce((most, width) => Math.max(most, width), 0);

    const choose = () => {
      const width = viewport.clientWidth;
      const page = pageRef.current;
      const gap = page ? parseFloat(getComputedStyle(page).columnGap) || 0 : 0;
      const fits = (need: number, cols: number) =>
        cols * need + (cols - 1) * gap <= width + 0.5;

      // Short names are the fallback for a single column that is still too
      // narrow for the full names.
      let short = false;
      let need = widest(fullWidths);
      if (!fits(need, 1) && shortWidths.length > 0) {
        short = true;
        need = widest(shortWidths);
      }

      // The fewest rows wins. On a tie (4 classes: 2 x 2 or 3 + 1) the smaller
      // count keeps the grid even.
      let cols = 1;
      let rows = Number.POSITIVE_INFINITY;
      for (let count = 1; count <= MAX_COLS; count += 1) {
        if (!fits(need, count)) continue;
        const lines = Math.ceil(classes.length / count);
        if (lines < rows) {
          rows = lines;
          cols = count;
        }
      }

      setLayout((current) =>
        current.cols === cols && current.short === short
          ? current
          : { cols, short },
      );
    };

    choose();
    const observer = new ResizeObserver(choose);
    observer.observe(viewport);
    window.addEventListener("resize", choose);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", choose);
    };
  }, [eventId, classes]);

  // Scroll on its own only when the classes are taller than the viewport.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const page = pageRef.current;
    if (!viewport || !page) return;

    const measure = () => {
      const overflow = page.offsetHeight > viewport.clientHeight + 2;
      if (!overflow) {
        setMarquee((current) => (current === null ? current : null));
        return;
      }
      const track = trackRef.current;
      const gap = track ? parseFloat(getComputedStyle(track).rowGap) || 0 : 0;
      const shift = page.offsetHeight + gap;
      const seconds = Math.max(8, shift / SCROLL_SPEED);
      setMarquee((current) =>
        current &&
        Math.abs(current.shift - shift) < 0.5 &&
        Math.abs(current.seconds - seconds) < 0.1
          ? current
          : { shift, seconds },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(page);
    return () => observer.disconnect();
  }, [eventId, classes, layout]);

  if (!eventId) {
    return (
      <div className="border border-dashed border-border/70 px-6 py-14 text-center">
        <p className="text-sm text-muted-foreground">
          This tournament has no eShoe event number yet.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Add it on the Send tab, then come back to the leaderboard.
        </p>
      </div>
    );
  }

  const pageStyle = { "--lb-cols": layout.cols } as CSSProperties;
  const trackStyle = marquee
    ? ({
        "--lb-shift": `${marquee.shift}px`,
        "--lb-duration": `${marquee.seconds}s`,
      } as CSSProperties)
    : undefined;

  const pageContent = (
    <>
      {classes.map((entry) => (
        <section key={entry.code} className="lb-block">
          <h3>
            {entry.code} — {entry.description}
          </h3>
          <ClassTable entry={entry} short={layout.short} />
        </section>
      ))}

      {!loading && !error && classes.length === 0 ? (
        <p className="lb-empty">
          No standings have been posted for this event yet.
        </p>
      ) : null}
    </>
  );

  const popOutUrl = `${window.location.origin}/tournament/${tournament.id}/leaderboard`;
  const returnTo = standalone
    ? `/tournament/${tournament.id}/leaderboard`
    : `/tournament/${tournament.id}?tab=leaderboard`;
  const signInHref = `/auth/freebuff/signin?returnTo=${encodeURIComponent(returnTo)}`;
  const popOut = () => {
    const opened = window.open(
      `/tournament/${tournament.id}/leaderboard`,
      `desk-leaderboard-${tournament.id}`,
      "popup=yes,width=1400,height=900",
    );
    if (opened) {
      opened.focus();
      setPopupBlocked(false);
    } else {
      setPopupBlocked(true);
    }
  };

  return (
    <div className={standalone ? "lb lb-standalone" : "lb lb-embed"}>
      <div className="lb-head">
        <div className="lb-titles">
          <h2>Event {eventId} — Leaderboard</h2>
          <p>
            {tournament.name}
            {tournament.sanctionId ? ` · ${tournament.sanctionId}` : ""}
          </p>
        </div>
        <div className="lb-actions">
          <span className="lb-meta">
            {loading && !updatedAt ? "Loading…" : null}
            {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : null}
            {live === "connected" ? (
              <span className="lb-live"> · Live</span>
            ) : null}
            {live === "unauthorized" ? (
              <>
                {" · "}
                <a className="lb-signin" href={signInHref}>
                  Sign in with Freebuff for live refresh
                </a>
              </>
            ) : null}
          </span>
          <button
            type="button"
            className="lb-button"
            onClick={() => setRound((current) => current + 1)}
            disabled={loading}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </button>
          {standalone ? (
            <Link to={`/tournament/${tournament.id}`} className="lb-button">
              Back to tournament
            </Link>
          ) : (
            <button type="button" className="lb-button" onClick={popOut}>
              <Maximize2 className="size-3.5" />
              Pop Out
            </button>
          )}
        </div>
      </div>

      {popupBlocked ? (
        <p className="lb-popup">
          The new window was blocked.{" "}
          <a href={popOutUrl} target="_blank" rel="noreferrer">
            Open the leaderboard
          </a>
        </p>
      ) : null}

      {error ? <p className="lb-error">{error}</p> : null}

      <div className="lb-viewport" ref={viewportRef}>
        <div
          className={
            marquee ? "lb-track is-scrolling" : "lb-track"
          }
          ref={trackRef}
          style={trackStyle}
        >
          <div className="lb-page" ref={pageRef} style={pageStyle}>
            {pageContent}
          </div>
          {marquee ? (
            <div
              className="lb-page lb-copy"
              style={pageStyle}
              aria-hidden="true"
            >
              {pageContent}
            </div>
          ) : null}
        </div>
      </div>

      {/* Hidden copies measured to pick the column count and the name form. */}
      {classes.length > 0 ? (
        <div className="lb-measure" ref={measureRef} aria-hidden="true">
          <div data-names="full">
            {classes.map((entry) => (
              <ClassTable
                key={`full-${entry.code}`}
                entry={entry}
                short={false}
              />
            ))}
          </div>
          <div data-names="short">
            {classes.map((entry) => (
              <ClassTable key={`short-${entry.code}`} entry={entry} short />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
