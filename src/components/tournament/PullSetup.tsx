import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CloudDownload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  eshoeClassDetails,
  eshoeSessionState,
  signInToEshoe,
  type EshoeSessionState,
} from "@/lib/eshoeClasses";
import { pullSetup, type PulledSetup, type PulledSigned } from "@/lib/eshoeEvent";
import { useTournaments } from "@/lib/tournamentStore";

/** "A (40 shoes, 6 players)" — one class in the review line. */
function classLabel(
  entry: PulledSetup["classes"][number],
  players: number,
): string {
  const shoes =
    entry.shoes === null ? "no shoe limit" : `${entry.shoes} shoes`;
  return `${entry.code} (${shoes}${players > 0 ? `, ${players} player${players === 1 ? "" : "s"}` : ""})`;
}

/**
 * Start a tournament from one already set up in eShoe.
 *
 * The director types the event id, which is also the number results are posted
 * against, and eShoe returns the name, sanction number, date, director and the
 * classes with their shoe limits. The setup is shown first, so a wrong id
 * costs nothing: the tournament is only made when Create is pressed.
 *
 * eShoe does not print the city, state or the entry list, so those are left
 * for the director.
 */
export function PullSetupDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (setup: PulledSetup, signed?: PulledSigned) => void;
}) {
  const book = useTournaments();
  const [eventId, setEventId] = useState("");
  const [pulled, setPulled] = useState<PulledSetup | null>(null);
  const [signed, setSigned] = useState<PulledSigned | null>(null);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<EshoeSessionState | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  // The class date, time and courts sit behind eShoe's login, so the dialog
  // asks for the session as soon as it opens rather than after a silent pull.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void eshoeSessionState().then((state) => {
      if (live) setSession(state);
    });
    return () => {
      live = false;
    };
  }, [open]);

  // A class with no draw yet prints no players in the pull, so its roster is
  // counted from the players page instead.
  const rosterCount = (entry: PulledSetup["classes"][number]): number => {
    if (entry.players.length > 0) return entry.players.length;
    const codes = new Set(
      [entry.code, entry.description].map((code) => code.trim().toUpperCase()),
    );
    return (signed?.players ?? []).filter((player) =>
      codes.has(player.className.trim().toUpperCase()),
    ).length;
  };
  const totalPlayers = pulled
    ? pulled.classes.reduce((sum, entry) => sum + rosterCount(entry), 0)
    : 0;
  const allGames = pulled ? pulled.classes.flatMap((entry) => entry.games) : [];
  const playedGames = allGames.filter(
    (game) =>
      game.approved ||
      game.p1Points !== null ||
      game.p2Points !== null ||
      game.p1Ringers !== null ||
      game.p2Ringers !== null,
  ).length;
  const existing = pulled
    ? book.find(
        (tournament) => tournament.eshoeEventId.trim() === pulled.eventId,
      )
    : undefined;

  const close = (next: boolean) => {
    if (!next) {
      setPulled(null);
      setSigned(null);
      setEventId("");
    }
    onOpenChange(next);
  };

  const pull = async () => {
    if (busy) return;
    setBusy(true);
    setPulled(null);
    setSigned(null);
    try {
      const setup = await pullSetup(eventId);
      setPulled(setup);
      // Signed in, the class form and the players page hold what the public
      // reads leave out: the time of play, the courts, the division and each
      // player's division. A read that fails leaves the public copy in place.
      const state = await eshoeSessionState();
      setSession(state);
      if (state.signedIn) {
        try {
          setSigned(await eshoeClassDetails(setup.eventId));
        } catch (caught) {
          setSigned(null);
          toast.error("eShoe did not give the class setup", {
            description: caught instanceof Error ? caught.message : undefined,
          });
        }
      }
      toast(
        `Read ${setup.name || `event ${setup.eventId}`} from eShoe — ${setup.classes.length} class${setup.classes.length === 1 ? "" : "es"}`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    setSigningIn(true);
    try {
      const state = await signInToEshoe(username.trim(), password);
      setSession(state);
      setPassword("");
      toast.success(`Signed in to eShoe as ${state.user}`);
      // The setup on screen was read without the login, so it is read again.
      if (pulled) {
        try {
          setSigned(await eshoeClassDetails(pulled.eventId));
        } catch (caught) {
          toast.error("eShoe did not give the class setup", {
            description: caught instanceof Error ? caught.message : undefined,
          });
        }
      }
    } catch (caught) {
      toast.error("eShoe did not sign in", {
        description: caught instanceof Error ? caught.message : undefined,
      });
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="tracking-tight">Pull from eShoe</DialogTitle>
          <DialogDescription>
            Read a tournament back from eShoe by its event id: the name, number,
            date, director, the classes, the players in them and every game,
            with the scores eShoe has accepted.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="pull-event-id">eShoe event id</Label>
            <Input
              id="pull-event-id"
              autoFocus
              value={eventId}
              inputMode="numeric"
              placeholder="4826006"
              className="h-9 w-40"
              onChange={(event) => setEventId(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void pull();
              }}
            />
          </div>
          <Button size="sm" onClick={pull} disabled={busy || !eventId.trim()}>
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CloudDownload className="size-3.5" />
            )}
            Read the setup
          </Button>
        </div>

        {session && !session.signedIn ? (
          <div className="border border-warm/60 bg-warm/5 p-3">
            <p className="text-[12px] font-medium">
              Dates and times need your eShoe sign-in
            </p>
            <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
              eShoe keeps the class date, time, courts and division behind its
              login. Sign in here and the setup is read with the pull.
            </p>
            <form onSubmit={signIn} className="mt-2 flex flex-wrap items-end gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="pull-eshoe-user">eShoe username</Label>
                <Input
                  id="pull-eshoe-user"
                  value={username}
                  autoComplete="username"
                  className="h-9 w-36"
                  onChange={(event) => setUsername(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pull-eshoe-pass">Password</Label>
                <Input
                  id="pull-eshoe-pass"
                  type="password"
                  value={password}
                  autoComplete="current-password"
                  className="h-9 w-36"
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={signingIn || !username.trim() || !password}
              >
                {signingIn ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : null}
                Sign in to eShoe
              </Button>
            </form>
          </div>
        ) : null}

        {pulled ? (
          <div className="border-t border-border/70 pt-3">
            <ul className="space-y-1 text-[13px]">
              <li>
                <span className="text-muted-foreground">Event</span>{" "}
                {pulled.name || "—"}
              </li>
              <li>
                <span className="text-muted-foreground">Number</span>{" "}
                {pulled.sanctionId || "—"}
              </li>
              <li>
                <span className="text-muted-foreground">Begins</span>{" "}
                {pulled.date || "—"}
              </li>
              <li>
                <span className="text-muted-foreground">Director</span>{" "}
                {pulled.director || "—"}
              </li>
              <li>
                <span className="text-muted-foreground">Class setup</span>{" "}
                {signed
                  ? `time, courts and divisions read from eShoe (${signed.details.length})`
                  : session?.signedIn
                    ? "eShoe did not give the class setup. Press Read the setup again."
                    : "not read — sign in above, then press Read the setup again"}
              </li>
              <li>
                <span className="text-muted-foreground">Classes</span>{" "}
                {pulled.classes.length === 0
                  ? "none yet"
                  : pulled.classes
                      .map((entry) => classLabel(entry, rosterCount(entry)))
                      .join(", ")}
              </li>
              <li>
                <span className="text-muted-foreground">Players</span>{" "}
                {totalPlayers === 0
                  ? "none on the event yet"
                  : `${totalPlayers}, each in their eShoe class`}
              </li>
              <li>
                <span className="text-muted-foreground">Games</span>{" "}
                {allGames.length === 0
                  ? "none in the draw yet"
                  : `${allGames.length}, ${playedGames} with a score`}
              </li>
            </ul>

            <p className="mt-3 text-[12px] text-muted-foreground">
              {existing
                ? `This replaces ${existing.name} in this browser with eShoe's copy — classes, players and every game, scores included. Anything done here and not sent to eShoe is replaced.`
                : "Players come out of the posted draw, and a class with no draw yet comes from eShoe's players page, which needs the sign-in. Games come out of the draw only. City and state are not printed, so those are left for you."}
            </p>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            disabled={!pulled}
            onClick={() => {
              if (pulled) onCreate(pulled, signed ?? undefined);
            }}
          >
            {existing
              ? `Update ${existing.name}`
              : pulled?.classes.length
                ? `Add to the desk with ${pulled.classes.length} classes${totalPlayers > 0 ? ` and ${totalPlayers} players` : ""}`
                : "Add to the desk"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
