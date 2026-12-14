import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Loader2, LogOut, Plus, RefreshCw, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  courtText,
  eshoeClassListFresh,
  eshoeEventPlayers,
  eshoeSessionState,
  pushEshoePlayers,
  saveEshoeClass,
  signInToEshoe,
  signOutOfEshoe,
  type EshoeClassDraft,
  type EshoeClassSummary,
  type EshoeEventPlayer,
  type EshoeSessionState,
} from "@/lib/eshoeClasses";
import {
  MAX_POINTS,
  isDoubles,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";

/** eShoe's division codes, by the names it prints. */
const DIVISION_CODES: Record<string, string> = {
  men: "AM",
  women: "AW",
  exempt: "AX",
  cadets: "CA",
  "cadet boys": "CB",
  "cadet girls": "CG",
  "elder men": "EM",
  "elder women": "EW",
  "junior boys": "JB",
  "junior girls": "JG",
  juniors: "JR",
  mixed: "MX",
  any: "NN",
  "senior men": "SM",
  "senior women": "SW",
};

/** A player's division as eShoe names it in an address: `EM`, or `1` for any. */
function divisionCode(name: string): string {
  return DIVISION_CODES[name.trim().toLowerCase()] ?? "1";
}

/**
 * eShoe's tie-break orders, in the desk's words.
 *
 * eShoe offers eight fixed orders. The desk's seven do not all line up with
 * them, so the closest is chosen; eShoe has nothing that puts points second
 * after ringers.
 */
const TIE_BREAKS: Record<string, number> = {
  "h2h-overavg": 4,
  "h2h-ringer": 3,
  "overavg-h2h": 5,
  "overavg-ringer": 6,
  "points-h2h": 7,
  "ringer-h2h": 1,
  "ringer-points": 1,
};

/** What the desk knows about one class, in the shape eShoe's form wants. */
function classDraft(
  tournament: Tournament,
  klass: TournamentClass,
  isNew: boolean,
): EshoeClassDraft {
  const date =
    klass.playDate?.trim() ||
    tournament.date ||
    new Date().toISOString().slice(0, 10);
  const code = (klass.name.trim() || "A").slice(0, 10).toUpperCase();
  const name = (klass.className?.trim() || klass.name.trim() || code).slice(0, 50);
  const time = klass.timeOfPlay?.trim() ?? "";
  return {
    code,
    name,
    // A missing time of play means "leave eShoe's alone". A new class needs one.
    timeOfPlay: time
      ? `${date}T${time.length === 5 ? `${time}:00` : time}`
      : isNew
        ? `${date}T08:00:00`
        : null,
    handicapPct: klass.handicapPct,
    tieBreaker: TIE_BREAKS[klass.rankMethod] ?? 5,
    pairing: klass.pairing === 2 || klass.pairing === 3 ? klass.pairing : 1,
    // eShoe's game end is either shoes or points, never both.
    gameEnd: klass.shoes === null ? 2 : 1,
    endAt:
      klass.shoes ??
      Math.min(100, Math.max(0, klass.endAtPoints ?? MAX_POINTS)),
    // A class with no courts line keeps eShoe's; a cleared one clears them.
    courts:
      klass.courts === undefined
        ? (isNew ? courtText(klass) : null)
        : klass.courts.trim(),
    division: klass.division?.trim() || (isNew ? "NN" : null),
  };
}

/** Whether eShoe's class entry is the desk's class, by code or by long name. */
function sameClass(
  entry: EshoeClassSummary,
  klass: TournamentClass,
): boolean {
  const wanted = [klass.name, klass.className ?? ""]
    .map((value) => value.trim().toUpperCase())
    .filter((value) => value !== "");
  return (
    wanted.includes(entry.code.trim().toUpperCase()) ||
    wanted.includes(entry.name.trim().toUpperCase())
  );
}

/**
 * Point the director at the sign-in box when a send needs a session.
 */
function askForSignIn(): void {
  const field = document.getElementById("eshoe-user");
  if (!field) return;
  field.scrollIntoView({ block: "center", behavior: "smooth" });
  window.setTimeout(() => field.focus(), 250);
}

/**
 * Make the desk's classes in eShoe.
 *
 * eShoe keeps an event's classes behind a login, so this panel asks for one.
 * The password goes to the desk's own server, which signs in and holds the
 * session; it is never saved with the tournament. A class already on the event
 * is updated rather than added a second time.
 */
export function EshoeClasses({
  tournament,
  onChange,
}: {
  tournament: Tournament;
  onChange: (changes: Partial<Tournament>) => void;
}) {
  const eventId = tournament.eshoeEventId.trim();
  const [session, setSession] = useState<EshoeSessionState>({
    signedIn: false,
    user: "",
  });
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [listed, setListed] = useState<{
    eventId: string;
    classes: EshoeClassSummary[];
  } | null>(null);
  const [busy, setBusy] = useState("");
  const [sendingAll, setSendingAll] = useState(false);
  const [people, setPeople] = useState<{
    eventId: string;
    rows: EshoeEventPlayer[];
  } | null>(null);
  const [sendingPeople, setSendingPeople] = useState(false);

  useEffect(() => {
    let live = true;
    eshoeSessionState()
      .then((state) => {
        if (live) setSession(state);
      })
      .finally(() => {
        if (live) setChecking(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(
    async (signedIn = session.signedIn) => {
      if (!/^\d{3,}$/.test(eventId)) return;
      try {
        const classes = await eshoeClassListFresh(eventId, signedIn);
        setListed({ eventId, classes });
      } catch {
        setListed({ eventId, classes: [] });
      }
      if (signedIn) {
        try {
          setPeople({ eventId, rows: await eshoeEventPlayers(eventId) });
        } catch {
          setPeople({ eventId, rows: [] });
        }
      }
    },
    [eventId, session.signedIn],
  );

  // The read lands in a callback, so the first render is not a state change.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const submitSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setSigningIn(true);
    try {
      const state = await signInToEshoe(username.trim(), password);
      setSession(state);
      setPassword("");
      toast.success(`Signed in to eShoe as ${state.user}`);
      await load(true);
    } catch (caught) {
      toast.error("eShoe did not sign in", {
        description: caught instanceof Error ? caught.message : undefined,
      });
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    try {
      await signOutOfEshoe();
    } finally {
      setSession({ signedIn: false, user: "" });
      toast("Signed out of eShoe");
    }
  };

  // A list read for another event says nothing about this one.
  const classes = listed && listed.eventId === eventId ? listed.classes : null;

  const existingFor = (klass: TournamentClass) =>
    classes?.find((entry) => sameClass(entry, klass));

  const sendClass = async (klass: TournamentClass) => {
    if (!session.signedIn) {
      toast.error("Sign in to eShoe first", {
        description: "eShoe needs your sign-in before the desk can change its classes.",
      });
      askForSignIn();
      return;
    }
    const existing = existingFor(klass);
    setBusy(klass.id);
    try {
      const saved = await saveEshoeClass(
        eventId,
        existing?.eventClassId ?? 0,
        classDraft(tournament, klass, !existing),
      );
      toast.success(saved.message);
      // The save answers with eShoe's own list, so the badge changes at once
      // even when the browser would hold an older copy of the API.
      if (saved.classes.length > 0) setListed({ eventId, classes: saved.classes });
      else await load();
    } catch (caught) {
      const note = caught instanceof Error ? caught.message : undefined;
      toast.error("eShoe did not take the class", { description: note });
      if (note?.includes("Sign in again")) setSession({ signedIn: false, user: "" });
    } finally {
      setBusy("");
    }
  };

  const sendMissing = async () => {
    if (!session.signedIn) {
      toast.error("Sign in to eShoe first", {
        description: "eShoe needs your sign-in before the desk can change its classes.",
      });
      askForSignIn();
      return;
    }
    const missing = tournament.classes.filter((klass) => !existingFor(klass));
    if (missing.length === 0) {
      toast("Every class is already in eShoe");
      return;
    }
    setSendingAll(true);
    let added = 0;
    let firstError = "";
    let latest: EshoeClassSummary[] = [];
    for (const klass of missing) {
      try {
        const saved = await saveEshoeClass(
          eventId,
          0,
          classDraft(tournament, klass, true),
        );
        added += 1;
        if (saved.classes.length > 0) latest = saved.classes;
      } catch (caught) {
        if (!firstError) {
          firstError = caught instanceof Error ? caught.message : "eShoe refused.";
        }
      }
    }
    if (latest.length > 0) setListed({ eventId, classes: latest });
    else await load();
    setSendingAll(false);
    if (added > 0) {
      toast.success(
        `${added} class${added === 1 ? "" : "es"} added to eShoe`,
        firstError ? { description: firstError } : undefined,
      );
    } else {
      toast.error("eShoe took no class", { description: firstError || undefined });
    }
  };

  // Every player this book has, with the eShoe class the book puts them in.
  const entrants: Array<{
    playerId: number;
    name: string;
    division: string;
    classId: number;
    /** Doubles: the team name eShoe should put on the player. */
    team: string;
  }> = [];
  {
    const seen = new Set<number>();
    for (const klass of tournament.classes) {
      const classId = classes?.find((entry) => sameClass(entry, klass))
        ?.eventClassId;
      for (const entrant of klass.entrants) {
        // eShoe's list holds players, not teams, so a doubles team goes as its
        // two partners, each carrying the team name eShoe puts beside them.
        const teamName = isDoubles(klass) ? entrant.name.trim() : "";
        const members = entrant.partners?.length
          ? entrant.partners
          : [{ playerId: entrant.playerId, name: entrant.name }];
        for (const member of members) {
          if (!member.playerId || seen.has(member.playerId)) continue;
          seen.add(member.playerId);
          entrants.push({
            playerId: member.playerId,
            name: member.name,
            division: entrant.division,
            classId: classId ?? 0,
            team: teamName,
          });
        }
      }
    }
    for (const entrant of tournament.entries) {
      if (!entrant.playerId || seen.has(entrant.playerId)) continue;
      seen.add(entrant.playerId);
      entrants.push({
        playerId: entrant.playerId,
        name: entrant.name,
        division: entrant.division,
        classId: 0,
        team: "",
      });
    }
  }

  const rows = people && people.eventId === eventId ? people.rows : null;
  const onEshoe = new Map(
    rows?.map((row) => [Number(row.card), row] as const) ?? [],
  );
  // A player with no class on eShoe still needs the class saved, and a partner
  // with no team still needs the team, so both count as missing until they
  // are on eShoe the way the desk has them.
  const missing = entrants.filter((person) => {
    const row = onEshoe.get(person.playerId);
    if (!row) return true;
    if (!(row.className ?? "").trim()) return true;
    return (
      person.team !== "" &&
      (row.team ?? "").trim().toLowerCase() !== person.team.toLowerCase()
    );
  });

  const sendPeople = async () => {
    if (!session.signedIn) {
      toast.error("Sign in to eShoe first", {
        description: "eShoe needs your sign-in before the desk can add players.",
      });
      askForSignIn();
      return;
    }
    if (missing.length === 0) {
      toast("Every player is already on the eShoe event");
      return;
    }
    setSendingPeople(true);
    try {
      const result = await pushEshoePlayers(
        eventId,
        missing.map((person) => ({
          playerId: person.playerId,
          classId: person.classId,
          division: divisionCode(person.division),
          team: person.team || undefined,
        })),
      );
      setPeople({ eventId, rows: result.players });
      const count = result.added.length;
      const problems = [
        ...result.failed
          .slice(0, 2)
          .map((entry) => `${entry.playerId}: ${entry.error}`),
        ...result.teamProblems.slice(0, 2),
      ];
      // Where eShoe put each player, so a class that did not stick shows.
      const sent = new Set(result.added);
      const counts = new Map<string, number>();
      for (const row of result.players) {
        if (!sent.has(Number(row.card))) continue;
        const key = row.className || "no class";
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const spread = [...counts]
        .map(([name, total]) => `${name}: ${total}`)
        .join(" · ");
      const placed = result.placed.length;
      const headline =
        count > 0
          ? `${placed} of ${count} player${count === 1 ? "" : "s"} in a class in eShoe`
          : result.error || "eShoe took no player";
      const description = [spread, ...problems].filter(Boolean).join(" · ");
      if (count > 0 && placed === count) {
        toast.success(headline, description ? { description } : undefined);
      } else if (count > 0) {
        toast.warning(headline, description ? { description } : undefined);
      } else {
        toast.error(headline, description ? { description } : undefined);
      }
    } catch (caught) {
      const note = caught instanceof Error ? caught.message : undefined;
      toast.error("eShoe did not take the players", { description: note });
      if (note?.includes("Sign in again")) setSession({ signedIn: false, user: "" });
    } finally {
      setSendingPeople(false);
    }
  };

  const missingCount = classes
    ? tournament.classes.filter((klass) => !existingFor(klass)).length
    : tournament.classes.length;
  const hasDoubles = tournament.classes.some(isDoubles);

  return (
    <section className="border border-border/70 bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium tracking-tight">Classes in eShoe</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Put this book&apos;s classes on the eShoe event. eShoe needs a
            sign-in for this; the sign-in is not part of the tournament file.
          </p>
        </div>
        {session.signedIn ? (
          <Badge variant="outline">Signed in as {session.user}</Badge>
        ) : checking ? (
          <Badge variant="outline">Checking the session</Badge>
        ) : null}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="eshoe-class-event">eShoe event id</Label>
          <Input
            id="eshoe-class-event"
            value={tournament.eshoeEventId}
            inputMode="numeric"
            placeholder="e.g. 4826006"
            onChange={(event) => onChange({ eshoeEventId: event.target.value })}
          />
          <p className="text-[11px] leading-4 text-muted-foreground">
            {eventId && classes
              ? `eShoe has ${classes.length} class${classes.length === 1 ? "" : "es"} on this event${classes.length ? `: ${classes.map((entry) => entry.code || entry.name).join(", ")}` : ""}.`
              : eventId
                ? "Reading the class list from eShoe."
                : "Set the event id before a class can be sent."}
          </p>
          <p className="text-[11px] leading-4 text-muted-foreground">
            {session.signedIn
              ? "This list is the one eShoe shows on the event, read with your sign-in."
              : "Signed out, this list comes from eShoe's public API."}
          </p>
        </div>
        <div className="space-y-2">
          {session.signedIn ? (
            <>
              <Label>eShoe session</Label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={signOut}>
                  <LogOut className="size-3.5" />
                  Sign out
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void load()}
                  aria-label="Read the class list again"
                >
                  <RefreshCw className="size-3.5" />
                  Refresh list
                </Button>
              </div>
              <p className="text-[11px] leading-4 text-muted-foreground">
                This browser keeps the session. It ends when you sign out, or
                when eShoe ends it.
              </p>
            </>
          ) : (
            <form onSubmit={submitSignIn} className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="eshoe-user">eShoe username</Label>
                  <Input
                    id="eshoe-user"
                    value={username}
                    autoComplete="username"
                    onChange={(event) => setUsername(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eshoe-pass">Password</Label>
                  <Input
                    id="eshoe-pass"
                    type="password"
                    value={password}
                    autoComplete="current-password"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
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
              <p className="text-[11px] leading-4 text-muted-foreground">
                The password goes to the desk, which signs in for you. The
                session stays in this browser and is never saved in the
                tournament.
              </p>
            </form>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
        <div>
          <p className="text-sm font-medium">Players on the eShoe event</p>
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
            {rows
              ? `eShoe has ${rows.length} player${rows.length === 1 ? "" : "s"} on this event. ${missing.length} of this book's ${entrants.length} still to send.`
              : session.signedIn
                ? "Reading the players from eShoe."
                : "Sign in to read and add the players."}
          </p>
          {hasDoubles ? (
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
              A doubles team goes to eShoe as its two players, and both carry
              the team name. eShoe makes the team on the event from that name.
            </p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={sendingPeople || missing.length === 0}
          onClick={() => void sendPeople()}
        >
          {sendingPeople ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <UserPlus className="size-3.5" />
          )}
          Send {missing.length} player{missing.length === 1 ? "" : "s"} to eShoe
        </Button>
      </div>

      <ul className="mt-4 divide-y divide-border/70 border-y border-border/70">
        {tournament.classes.map((klass) => {
          const existing = existingFor(klass);
          const courts = klass.courts?.trim() || courtText(klass);
          return (
            <li key={klass.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">Class {klass.name}</span>
                <span className="ml-2 text-muted-foreground">
                  {klass.shoes === null
                    ? `ends at ${MAX_POINTS} points`
                    : `${klass.shoes} shoes`}
                  {courts ? ` · courts ${courts}` : " · no courts yet"}
                </span>
              </span>
              <Badge
                variant="outline"
                className={existing ? "text-muted-foreground" : "border-warm/60 text-warm"}
              >
                {existing ? "In eShoe" : "Not in eShoe"}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                disabled={busy === klass.id}
                onClick={() => void sendClass(klass)}
              >
                {busy === klass.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                {existing ? "Update in eShoe" : "Add to eShoe"}
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={sendingAll || missingCount === 0}
          onClick={() => void sendMissing()}
        >
          {sendingAll ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Add {missingCount} missing class{missingCount === 1 ? "" : "es"} to eShoe
        </Button>
        <p className="text-[11px] leading-4 text-muted-foreground">
          A class already on the event is updated with the code, shoes and
          courts this book has.
        </p>
      </div>
    </section>
  );
}
