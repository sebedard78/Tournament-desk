import { motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ThemeToggle } from "@/components/ThemeToggle";
import { applyRefresh, nextGameAfter, type CourtSlot } from "@/lib/boardState";
import {
  addScore,
  approveGame,
  CALLED_SCORES,
  changeFrame as changeFrameCall,
  courtGames,
  deleteFrame as deleteFrameCall,
  startGame,
  undoLastScore,
} from "@/lib/eshoeApi";
import { fetchLiveRows, type LiveRow } from "@/lib/eshoeWeb";
import {
  footLine,
  leaderOf,
  pairLabel,
  statusOf,
  type GameFrames,
  type GamePair,
  type PairStatus,
} from "@/lib/gamepair";
import { cn } from "@/lib/utils";

/**
 * How often the read-only page is re-read.
 *
 * This is a public server-rendered table, so a tight loop is just rude rather
 * than risky; ten seconds keeps a hall display current without becoming a
 * crawler. `?refresh=once` loads once and stops.
 */
const POLL_MS = 10_000;

type Pin = { gameId: number; gameGUID: string };

/**
 * What the board should show, taken from the URL so a display can be linked,
 * bookmarked and reopened on a second screen without any stored state.
 *
 * - `?game=<gameId>:<gameGUID>` (repeatable) pins exact games.
 * - `?class=<id>&courts=1,2` resolves whichever game is drawn on each court.
 */
type BoardTarget =
  | { kind: "pinned"; pins: Pin[] }
  | { kind: "courts"; classId: number; courts: number[] }
  | { kind: "none" };

function parseTarget(params: URLSearchParams): BoardTarget {
  const pins: Pin[] = [];
  for (const raw of params.getAll("game")) {
    const [id, guid] = raw.split(":");
    const gameId = Number(id);
    if (Number.isInteger(gameId) && gameId > 0 && guid) {
      pins.push({ gameId, gameGUID: guid });
    }
  }
  if (pins.length > 0) return { kind: "pinned", pins };

  const classId = Number(params.get("class"));
  const courts = (params.get("courts") ?? "")
    .split(",")
    .map((court) => Number(court.trim()))
    .filter((court) => Number.isInteger(court) && court > 0);

  if (Number.isInteger(classId) && classId > 0 && courts.length > 0) {
    return { kind: "courts", classId, courts };
  }
  return { kind: "none" };
}

/**
 * Move a finished court onto its next game: read the draw for that court, take
 * the lowest game number above the one that just ended, and attach to it once.
 * A court with nothing further comes back settled, keeping its Final panel.
 *
 * Shared by the poller (a game that left the live page) and by Approve (a game
 * the operator just signed off), because both end the same way.
 */
async function rollCourt(
  slot: CourtSlot,
  signal?: AbortSignal,
): Promise<CourtSlot> {
  const court = Number(slot.pair.Court);
  if (!Number.isFinite(court)) return { ...slot, settled: true };

  const draw = await courtGames(slot.pair.EventClassId, court, signal);
  const next = nextGameAfter(slot.pair, draw);
  if (!next) return { ...slot, settled: true };

  const pair = await startGame(next.gameId, next.gameGUID, signal);
  return { ...slot, pair, missing: 0, done: false };
}

type Phase = "idle" | "connecting" | "live";

/**
 * Attaches to each game once, keeps the numbers current from eShoe's public
 * games-in-progress page, moves a finished court onto its next game, and sends
 * the scores the operator calls.
 *
 * `GameStart` is the only GET that carries scores but it is named as an
 * action, so it is used exactly the way the desktop client uses it — once per
 * game, when that game is loaded — and every refresh in between is a plain GET
 * of a page with no write path. Writes happen only when a button is pressed,
 * and the game they return replaces what the board is showing. A game that
 * fails to load stays pending and is retried, so one slow court does not take
 * the others off the screen.
 */
function useCourtSlots(
  target: BoardTarget,
  search: string,
  refreshOnce: boolean,
) {
  const [slots, setSlots] = useState<CourtSlot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [busy, setBusy] = useState<string | null>(null);

  // The poller and the score buttons both write here, so the live array lives
  // in a ref and the state is only the rendered copy of it.
  const boardRef = useRef<CourtSlot[]>([]);

  const publish = useCallback((next: CourtSlot[]) => {
    boardRef.current = next;
    setSlots(next.map((slot) => ({ ...slot })));
  }, []);

  const submit = useCallback(
    async (key: string, call: (pair: GamePair) => Promise<GamePair>) => {
      const slot = boardRef.current.find((entry) => entry.key === key);
      if (!slot) return;

      setBusy(key);
      try {
        const pair = await call(slot.pair);
        publish(
          boardRef.current.map((entry) =>
            entry.key === key
              ? { ...entry, pair, missing: 0, done: false }
              : entry,
          ),
        );
        setUpdatedAt(new Date());
        setError(null);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        setBusy(null);
      }
    },
    [publish],
  );

  const score = useCallback(
    (key: string, playerId: number, calledScore: number) =>
      submit(key, (pair) =>
        addScore(pair.GameId, pair.GameGUID, playerId, calledScore),
      ),
    [submit],
  );

  const undo = useCallback(
    (key: string) =>
      submit(key, (pair) => undoLastScore(pair.GameId, pair.GameGUID)),
    [submit],
  );

  const editFrame = useCallback(
    (key: string, frameId: number, playerId: number, calledScore: number) =>
      submit(key, (pair) =>
        changeFrameCall(
          pair.GameId,
          pair.GameGUID,
          frameId,
          playerId,
          calledScore,
        ),
      ),
    [submit],
  );

  const removeFrame = useCallback(
    (key: string, frameId: number) =>
      submit(key, (pair) =>
        deleteFrameCall(pair.GameId, pair.GameGUID, frameId),
      ),
    [submit],
  );

  /**
   * Re-attach to the game on demand.
   *
   * The scheduled refresh reads a page that carries no frame detail, so a game
   * scored from another device leaves this table stale. This is the operator's
   * deliberate one-off `GameStart` to pull the frames back — never a timer.
   */
  const reload = useCallback(
    (key: string) =>
      submit(key, (pair) => startGame(pair.GameId, pair.GameGUID)),
    [submit],
  );

  /**
   * Sign the game off, then move the court on straight away.
   *
   * Unlike a scheduled refresh this cannot wait a cycle: once a game is approved
   * the court is free, and an empty panel on a hall display is the one thing
   * worse than a late score. A court with no next game keeps its Final panel.
   */
  const approve = useCallback(
    async (key: string) => {
      const slot = boardRef.current.find((entry) => entry.key === key);
      if (!slot) return;

      setBusy(key);
      try {
        // The route reports success/failure, not the game, so the pair the
        // board is already showing is the one that becomes Final.
        await approveGame(slot.pair.GameId);
        const approved: GamePair = { ...slot.pair, Approved: true };
        const next = await rollCourt({
          ...slot,
          pair: approved,
          done: true,
          missing: 0,
        });
        publish(
          boardRef.current.map((entry) => (entry.key === key ? next : entry)),
        );
        setUpdatedAt(new Date());
        setError(null);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        setBusy(null);
      }
    },
    [publish],
  );

  // Keyed on the raw query string: a new URL restarts the poller, and a
  // re-render with the same query leaves it running untouched. The target is
  // re-parsed here rather than captured so the effect needs no other input.
  useEffect(() => {
    const current = parseTarget(new URLSearchParams(search));

    // A new URL means a new board. Without this the previous target's courts
    // stay in the buffer, so the next attach appends to them and the same game
    // shows twice — or a different class's courts sit alongside the new ones.
    // The visible state is cleared on the first tick rather than here, which
    // also keeps the effect body free of state calls.
    boardRef.current = [];
    let fresh = true;

    if (current.kind === "none") return;

    const controller = new AbortController();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Games that still need loading.
     *
     * A pin stays here when its `GameStart` fails, so a court that answers 500
     * is retried on the next tick instead of blanking the board or waiting for
     * the operator to press Reload. Loaded games leave the list, which keeps
     * `GameStart` to once per game.
     */
    let pending: Pin[] = current.kind === "pinned" ? [...current.pins] : [];

    // `?class=&courts=` names courts, not games, so each court has to be
    // matched to the game it is actually on. A court drops out of this list
    // once that game is known, or once its draw proves nothing is left to
    // play, so a finished court is not re-probed on every tick.
    let unresolvedCourts: number[] =
      current.kind === "courts" ? [...current.courts] : [];

    const loadedKeys = () => new Set(boardRef.current.map((slot) => slot.key));

    const toSlot = (pair: GamePair): CourtSlot => ({
      key: pair.GameGUID,
      pair,
      missing: 0,
      done: false,
      settled: false,
    });

    type CourtRead =
      | { kind: "game"; pair: GamePair }
      | { kind: "done" }
      | { kind: "failed"; message: string };

    /**
     * The game a court is actually on: the first game in its draw that has not
     * been signed off.
     *
     * Games before it are finished and games after it are still to be played,
     * and `EventCourtGames` cannot tell them apart — approval is only visible on
     * the game itself. So this walks the draw and stops at the first open game:
     * one `GameStart` per completed game on that court, once when the board
     * attaches, never on a timer. Handing back the pair avoids a second attach
     * to a game that was just loaded here.
     */
    /**
     * Games already probed, by GUID. Approval never goes back to false, so a
     * retry after a failed probe does not walk the approved games again: a
     * finished class costs one pass over its draw, not one pass per tick.
     */
    const approvals = new Map<string, boolean>();

    /**
     * eShoe's CDN drops a request now and then — a 500, or a certificate from
     * its proxy. A single transient failure must not cost a court its place on
     * the board, so every probe is tried twice before the round gives up.
     */
    const attachOnce = async (pin: Pin): Promise<GamePair> => {
      let lastError: unknown;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          return await startGame(pin.gameId, pin.gameGUID, controller.signal);
        } catch (failure) {
          if (controller.signal.aborted) throw failure;
          lastError = failure;
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
      throw lastError;
    };

    const readCurrentGame = async (court: number): Promise<CourtRead> => {
      if (current.kind !== "courts") return { kind: "done" };

      try {
        const draw = await courtGames(
          current.classId,
          court,
          controller.signal,
        );
        const ordered = [...draw].sort((a, b) => a.game - b.game);
        for (const entry of ordered) {
          if (approvals.get(entry.gameGUID) === true) continue;
          const pair = await attachOnce(entry);
          if (!pair.Approved) return { kind: "game", pair };
          approvals.set(entry.gameGUID, true);
        }
        return { kind: "done" };
      } catch (failure) {
        return {
          kind: "failed",
          message: failure instanceof Error ? failure.message : String(failure),
        };
      }
    };

    /**
     * Load every pending game, independently and in parallel.
     *
     * This is the other non-plain-read call, made once per game; only the ones
     * that failed are tried again on the next tick.
     */
    const attachPending = async (): Promise<{
      added: CourtSlot[];
      problems: string[];
    }> => {
      // Never attach a game that is already on screen: a retry after a partial
      // failure must not add a second panel for the court that did load.
      const taken = loadedKeys();
      pending = pending.filter((pin) => !taken.has(pin.gameGUID));

      const attempts = await Promise.all(
        pending.map(async (pin) => {
          try {
            const pair = await attachOnce(pin);
            return { pin, pair, error: null as string | null };
          } catch (failure) {
            return {
              pin,
              pair: null,
              error:
                failure instanceof Error ? failure.message : String(failure),
            };
          }
        }),
      );

      const added: CourtSlot[] = [];
      const failed: Pin[] = [];
      const problems: string[] = [];

      for (const attempt of attempts) {
        if (attempt.pair) {
          added.push({
            key: attempt.pair.GameGUID,
            pair: attempt.pair,
            missing: 0,
            done: false,
            settled: false,
          });
        } else {
          failed.push(attempt.pin);
          if (attempt.error) problems.push(attempt.error);
        }
      }

      pending = failed;
      return { added, problems };
    };

    /** One request per event and class, shared by every game in it. */
    const loadRows = async (games: GamePair[]): Promise<Map<string, LiveRow[]>> => {
      const groups = new Map<string, { eventId: number; classId: number }>();
      for (const game of games) {
        groups.set(`${game.EventId}:${game.EventClassId}`, {
          eventId: game.EventId,
          classId: game.EventClassId,
        });
      }

      const rows = new Map<string, LiveRow[]>();
      for (const [key, group] of groups) {
        rows.set(
          key,
          await fetchLiveRows(group.eventId, group.classId, controller.signal),
        );
      }
      return rows;
    };

    const tick = async () => {
      const problems: string[] = [];
      try {
        if (fresh) {
          fresh = false;
          setSlots([]);
          setError(null);
          setUpdatedAt(null);
        }

        if (boardRef.current.length === 0) setPhase("connecting");

        if (unresolvedCourts.length > 0) {
          const taken = loadedKeys();
          const reads = await Promise.all(
            unresolvedCourts.map(async (court) => ({
              court,
              read: await readCurrentGame(court),
            })),
          );
          if (stopped) return;

          const stillOpen: number[] = [];
          const found: CourtSlot[] = [];
          for (const { court, read } of reads) {
            if (read.kind === "failed") {
              problems.push(read.message);
              stillOpen.push(court);
            } else if (read.kind === "game") {
              if (!taken.has(read.pair.GameGUID)) found.push(toSlot(read.pair));
            }
            // "done" drops the court: its draw has nothing left to play.
          }

          unresolvedCourts = stillOpen;
          if (found.length > 0) {
            publish([...boardRef.current, ...found]);
          }
        }

        if (pending.length > 0) {
          const attached = await attachPending();
          if (stopped) return;
          problems.push(...attached.problems);
          if (attached.added.length > 0) {
            publish([...boardRef.current, ...attached.added]);
          }
        }

        // Nothing on screen. If a court could not be read, say why and let the
        // next tick retry it; if the draws simply hold no open game, that is a
        // normal state rather than a failure, so it is not reported as one.
        if (boardRef.current.length === 0) {
          if (problems.length > 0) throw new Error(problems[0]);
          setPhase("live");
          setError(null);
          setUpdatedAt(new Date());
          return;
        }

        setPhase("live");

        // Games already showing Final keep the panel for one round before the
        // next game replaces them, so the last score is actually readable.
        const readyToRoll = new Set(
          boardRef.current
            .filter((slot) => slot.done && !slot.settled)
            .map((slot) => slot.key),
        );

        const rows = await loadRows(
          boardRef.current.filter((slot) => !slot.done).map((slot) => slot.pair),
        );
        if (stopped) return;
        publish(
          applyRefresh(
            boardRef.current,
            (pair) => rows.get(`${pair.EventId}:${pair.EventClassId}`) ?? [],
          ),
        );

        const advanced: CourtSlot[] = [];
        for (const slot of boardRef.current) {
          advanced.push(
            readyToRoll.has(slot.key)
              ? await rollCourt(slot, controller.signal)
              : slot,
          );
        }
        if (stopped) return;
        publish(advanced);

        setError(problems.length > 0 ? problems.join(" · ") : null);
        setUpdatedAt(new Date());
      } catch (failure) {
        if (stopped || controller.signal.aborted) return;
        setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        if (!stopped && !refreshOnce) timer = setTimeout(tick, POLL_MS);
      }
    };

    void tick();

    return () => {
      stopped = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [search, refreshOnce, publish]);

  // With nothing to poll, report an idle board rather than whatever the last
  // target left in state.
  if (target.kind === "none") {
    return {
      slots: [] as CourtSlot[],
      error: null,
      updatedAt: null,
      phase: "idle" as Phase,
      busy: null,
      score: () => {},
      undo: () => {},
      editFrame: () => {},
      removeFrame: () => {},
      reload: () => {},
      approve: () => {},
    };
  }
  return {
    slots,
    error,
    updatedAt,
    phase,
    busy,
    score,
    undo,
    editFrame,
    removeFrame,
    reload,
    approve,
  };
}

const STATUS_LABEL: Record<PairStatus, string> = {
  final: "Final",
  live: "In progress",
  waiting: "Waiting",
};

function PlayerRow({
  name,
  score,
  leading,
  forfeit,
}: {
  name: string;
  score: number;
  leading: boolean;
  forfeit: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-6 py-5 sm:py-6">
      <p
        title={name}
        className={cn(
          "min-w-0 truncate text-2xl sm:text-3xl xl:text-4xl",
          leading ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {name}
      </p>
      <p
        className={cn(
          "shrink-0 leading-none font-light tabular-nums text-7xl sm:text-8xl xl:text-9xl",
          leading ? "text-warm" : "text-muted-foreground",
        )}
      >
        {forfeit ? "FF" : score}
      </p>
    </div>
  );
}

/** The ten calls eShoe accepts for one player. */
function ScorePad({
  name,
  disabled,
  onPick,
}: {
  name: string;
  disabled: boolean;
  onPick: (calledScore: number) => void;
}) {
  return (
    <div>
      <p className="truncate text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        {name}
      </p>
      <div className="mt-1.5 grid grid-cols-5 gap-1">
        {CALLED_SCORES.map((call) => (
          <button
            key={call.value}
            type="button"
            title={`${call.label} (${call.value})`}
            disabled={disabled}
            onClick={() => onPick(call.value)}
            className="border border-border/70 py-2 text-[11px] tabular-nums text-foreground transition-colors hover:border-warm hover:text-warm disabled:opacity-40"
          >
            {call.short}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The game's frames, each call correctable by tapping it and a delete per row.
 *
 * The list comes from the last response the API gave us — attach or a write —
 * because the read-only page the board polls carries no frame detail.
 */
function FrameList({
  pair,
  busy,
  onChange,
  onDelete,
  onReload,
}: {
  pair: GamePair;
  busy: boolean;
  onChange: (frameId: number, playerId: number, calledScore: number) => void;
  onDelete: (frameId: number) => void;
  onReload: () => void;
}) {
  const [editing, setEditing] = useState<{
    frameId: number;
    playerId: number;
  } | null>(null);

  const frames = useMemo(
    () => [...pair.Frames].sort((a, b) => a.FrameId - b.FrameId),
    [pair.Frames],
  );

  const nameOf = (playerId: number) =>
    playerId === pair.P1PlayerId ? pair.P1FullName : pair.P2FullName;

  const callCell = (frame: GameFrames, side: "P1" | "P2") => {
    const playerId = side === "P1" ? pair.P1PlayerId : pair.P2PlayerId;
    const marks = side === "P1" ? frame.P1Ringers : frame.P2Ringers;
    const points = side === "P1" ? frame.P1Points : frame.P2Points;
    const active =
      editing?.frameId === frame.FrameId && editing.playerId === playerId;

    return (
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          setEditing(active ? null : { frameId: frame.FrameId, playerId })
        }
        title={`Change ${nameOf(playerId)}'s call in frame ${frame.FrameId}`}
        className={cn(
          "flex w-full items-baseline justify-between gap-2 border px-1.5 py-1 text-left transition-colors disabled:opacity-40",
          active
            ? "border-warm text-warm"
            : "border-transparent hover:border-border",
        )}
      >
        <span className="truncate text-[11px] tabular-nums">{marks || "—"}</span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {points}
        </span>
      </button>
    );
  };

  return (
    <div className="mt-4 border-t border-border/60 pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          Frames
        </p>
        <div className="flex items-baseline gap-2">
          {frames.length > 0 ? (
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70">
              Tap a call to correct it
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={onReload}
            title="Re-read this game from eShoe and rebuild the frame list"
            className="border border-border/70 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:border-warm hover:text-warm disabled:opacity-40"
          >
            {busy ? "…" : "Reload"}
          </button>
        </div>
      </div>

      {frames.length === 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground/80">
          No frames yet.
        </p>
      ) : (
        <div className="mt-2 border border-border/60">
          <div className="grid grid-cols-[2rem_1fr_1fr_1.75rem] gap-1 border-b border-border/60 px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70">
            <span>#</span>
            <span className="truncate">{pair.P1FullName}</span>
            <span className="truncate">{pair.P2FullName}</span>
            <span />
          </div>
          <div className="divide-y divide-border/50">
            {frames.map((frame) => (
              <div
                key={frame.FrameId}
                className="grid grid-cols-[2rem_1fr_1fr_1.75rem] items-center gap-1 px-2 py-1"
              >
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {frame.FrameId}
                </span>
                {callCell(frame, "P1")}
                {callCell(frame, "P2")}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDelete(frame.FrameId)}
                  title={`Delete frame ${frame.FrameId}`}
                  className="justify-self-end border border-transparent px-1 text-[13px] leading-none text-muted-foreground transition-colors hover:border-destructive/60 hover:text-destructive disabled:opacity-40"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {editing ? (
        <div className="mt-2 border border-warm/40 p-2">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-[10px] uppercase tracking-[0.14em] text-warm">
              Frame {editing.frameId} · {nameOf(editing.playerId)}
            </p>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="shrink-0 text-[10px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
          <div className="mt-1.5 grid grid-cols-5 gap-1">
            {CALLED_SCORES.map((call) => (
              <button
                key={call.value}
                type="button"
                disabled={busy}
                title={`${call.label} (${call.value})`}
                onClick={() => {
                  onChange(editing.frameId, editing.playerId, call.value);
                  setEditing(null);
                }}
                className="border border-border/70 py-1.5 text-[11px] tabular-nums text-foreground transition-colors hover:border-warm hover:text-warm disabled:opacity-40"
              >
                {call.short}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One court: who is playing, their scores, and the shoes/ringers footer. */
function CourtPanel({
  pair,
  index,
  busy,
  onScore,
  onUndo,
  onEditFrame,
  onDeleteFrame,
  onReload,
  onApprove,
}: {
  pair: GamePair;
  index: number;
  busy: boolean;
  onScore: (playerId: number, calledScore: number) => void;
  onUndo: () => void;
  onEditFrame: (
    frameId: number,
    playerId: number,
    calledScore: number,
  ) => void;
  onDeleteFrame: (frameId: number) => void;
  onReload: () => void;
  onApprove: () => void;
}) {
  const [entry, setEntry] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // There is no un-approve route, so the second press has to happen soon after
  // the first rather than staying armed for the rest of the session.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);
  const leader = leaderOf(pair);
  const status = statusOf(pair);

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.08, ease: "easeOut" }}
      className={cn(
        "flex min-h-[20rem] flex-col border bg-card p-5 sm:p-7",
        status === "final" ? "border-warm/40" : "border-border/70",
      )}
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-xs uppercase tracking-[0.24em] text-warm">
          {pairLabel(pair)}
        </p>
        <p
          className={cn(
            "shrink-0 text-[10px] uppercase tracking-[0.16em]",
            status === "final" ? "text-warm" : "text-muted-foreground",
          )}
        >
          {STATUS_LABEL[status]}
        </p>
      </div>

      <div className="mt-6 flex-1 divide-y divide-border/60 border-y border-border/60">
        <PlayerRow
          name={pair.P1FullName}
          score={pair.P1Points}
          leading={leader === "P1"}
          forfeit={pair.P1Forfeit}
        />
        <PlayerRow
          name={pair.P2FullName}
          score={pair.P2Points}
          leading={leader === "P2"}
          forfeit={pair.P2Forfeit}
        />
      </div>

      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="text-sm uppercase tracking-[0.2em] text-muted-foreground tabular-nums">
          {footLine(pair)}
        </p>
        {status === "final" ? null : (
          <button
            type="button"
            onClick={() => setEntry((open) => !open)}
            aria-expanded={entry}
            className="shrink-0 border border-border/70 px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-warm hover:text-warm"
          >
            {entry ? "Done" : "Score"}
          </button>
        )}
      </div>

      {entry ? (
        <div className="mt-4 border-t border-border/60 pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <ScorePad
              name={pair.P1FullName}
              disabled={busy}
              onPick={(calledScore) => onScore(pair.P1PlayerId, calledScore)}
            />
            <ScorePad
              name={pair.P2FullName}
              disabled={busy}
              onPick={(calledScore) => onScore(pair.P2PlayerId, calledScore)}
            />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={onUndo}
              disabled={busy}
              className="border border-border/70 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-destructive/60 hover:text-destructive disabled:opacity-40"
            >
              {busy ? "Sending…" : "Undo last score"}
            </button>
            <button
              type="button"
              disabled={busy}
              title="Sign this game off and move the court on. There is no un-approve."
              onClick={() => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                setConfirming(false);
                onApprove();
              }}
              className={cn(
                "border px-3 py-2 text-[10px] uppercase tracking-[0.16em] transition-colors disabled:opacity-40",
                confirming
                  ? "border-warm bg-warm/10 text-warm"
                  : "border-border/70 text-muted-foreground hover:border-warm hover:text-warm",
              )}
            >
              {busy
                ? "Sending…"
                : confirming
                  ? "Confirm approve"
                  : "Approve game"}
            </button>
          </div>

          <FrameList
            pair={pair}
            busy={busy}
            onChange={onEditFrame}
            onDelete={onDeleteFrame}
            onReload={onReload}
          />
        </div>
      ) : null}
    </motion.article>
  );
}

/** Shown when the URL names nothing to display. */
function ConnectPanel({
  onConnect,
}: {
  onConnect: (classId: number, courts: string) => void;
}) {
  const [classId, setClassId] = useState("");
  const [courts, setCourts] = useState("1,2");
  const ready =
    Number.isInteger(Number(classId)) &&
    Number(classId) > 0 &&
    courts.trim().length > 0;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onConnect(Number(classId), courts.trim());
      }}
      className="mx-auto mt-12 max-w-lg border border-border/70 bg-card p-6 sm:p-8"
    >
      <p className="text-xs uppercase tracking-[0.24em] text-warm">
        Connect to eShoe
      </p>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        The board reads the live games the courts are running. Enter the class
        and the courts to show, then leave it running.
      </p>

      <label className="mt-6 block text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        Class id
        <input
          value={classId}
          onChange={(event) => setClassId(event.target.value)}
          inputMode="numeric"
          placeholder="e.g. 4521"
          className="mt-1.5 w-full border border-border/70 bg-background px-3 py-2 text-base tabular-nums text-foreground outline-none focus:border-warm"
        />
      </label>

      <label className="mt-4 block text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        Courts
        <input
          value={courts}
          onChange={(event) => setCourts(event.target.value)}
          placeholder="1,2"
          className="mt-1.5 w-full border border-border/70 bg-background px-3 py-2 text-base tabular-nums text-foreground outline-none focus:border-warm"
        />
      </label>

      <button
        type="submit"
        disabled={!ready}
        className="mt-6 w-full border border-warm/60 px-4 py-2.5 text-xs uppercase tracking-[0.2em] text-warm transition-colors hover:bg-warm/10 disabled:opacity-40"
      >
        Load board
      </button>

      <p className="mt-4 text-[10px] leading-relaxed uppercase tracking-[0.14em] text-muted-foreground/70">
        Or pin a game directly: /board?game=&lt;gameId&gt;:&lt;gameGUID&gt;
      </p>
      <p className="mt-1 text-[10px] leading-relaxed uppercase tracking-[0.14em] text-muted-foreground/70">
        Add &amp;refresh=once to load the game and never re-read it
      </p>
    </form>
  );
}

/**
 * `/board` — the big screen. Two courts at a time, no scrolling: a display in a
 * hall should be readable from the other end of the pits. Score entry hides
 * behind one button per court so the display stays clean.
 */
export default function Board() {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.toString();
  const target = useMemo(
    () => parseTarget(new URLSearchParams(search)),
    [search],
  );
  const refreshOnce = searchParams.get("refresh") === "once";
  const {
    slots,
    error,
    updatedAt,
    phase,
    busy,
    score,
    undo,
    editFrame,
    removeFrame,
    reload,
    approve,
  } = useCourtSlots(target, search, refreshOnce);

  const chip =
    target.kind === "none"
      ? "Not connected"
      : phase === "live"
        ? "Live"
        : phase === "connecting"
          ? "Connecting"
          : "Offline";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 sm:px-7">
          <Link
            to="/"
            className="text-[13px] font-medium uppercase tracking-[0.34em] text-foreground"
          >
            Ringer
          </Link>
          <span className="text-sm uppercase tracking-[0.18em] text-muted-foreground">
            Court board
          </span>
          <span className="ml-auto flex items-center gap-3">
            <span
              className={cn(
                "flex items-center gap-2 border px-2.5 py-1 text-[10px] uppercase tracking-[0.16em]",
                error
                  ? "border-destructive/50 text-destructive"
                  : phase === "live"
                    ? "border-warm/50 text-warm"
                    : "border-border/70 text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  error
                    ? "bg-destructive"
                    : phase === "live"
                      ? "animate-pulse bg-warm"
                      : "bg-muted-foreground",
                )}
              />
              {error && phase === "live" ? "Stale" : chip}
              {updatedAt ? (
                <span className="text-muted-foreground tabular-nums">
                  {updatedAt.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
              ) : null}
            </span>
            {target.kind !== "none" ? (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Disconnect
              </button>
            ) : null}
            <ThemeToggle />
          </span>
        </div>
      </header>

      <main className="flex-1 px-5 py-5 sm:px-7">
        {error ? (
          <p className="mb-4 border border-destructive/40 px-4 py-2.5 text-sm text-destructive">
            {error}
            {slots.length > 0
              ? " — showing the last scores that loaded."
              : refreshOnce
                ? " — loaded once, so this will not retry."
                : " — retrying every 10 seconds."}
          </p>
        ) : null}

        {target.kind === "none" ? (
          <ConnectPanel
            onConnect={(classId, courts) =>
              setSearchParams({ class: String(classId), courts })
            }
          />
        ) : (
          <>
            {slots.length === 0 ? (
              // With an error showing, the banner already says what happened and
              // that it is retrying; a second "Loading…" line would contradict it.
              error ? null : (
                <p className="py-24 text-center text-lg text-muted-foreground">
                  {phase === "connecting"
                    ? "Loading the games on those courts…"
                    : "No games on the courts right now."}
                </p>
              )
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {slots.map((slot, index) => (
                  <CourtPanel
                    key={slot.key}
                    pair={slot.pair}
                    index={index}
                    busy={busy === slot.key}
                    onScore={(playerId, calledScore) =>
                      score(slot.key, playerId, calledScore)
                    }
                    onUndo={() => undo(slot.key)}
                    onEditFrame={(frameId, playerId, calledScore) =>
                      editFrame(slot.key, frameId, playerId, calledScore)
                    }
                    onDeleteFrame={(frameId) =>
                      removeFrame(slot.key, frameId)
                    }
                    onReload={() => reload(slot.key)}
                    onApprove={() => approve(slot.key)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
