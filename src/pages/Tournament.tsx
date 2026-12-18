import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, Plus, Printer, Trash2 } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ClassSettings } from "@/components/tournament/ClassSettings";
import { DrawPanel } from "@/components/tournament/DrawPanel";
import { EntriesPanel } from "@/components/tournament/EntriesPanel";
import { EntryPool } from "@/components/tournament/EntryPool";
import { EshoeClasses } from "@/components/tournament/EshoeClasses";
import { LeaderboardBoard } from "@/components/tournament/LeaderboardBoard";
import { ResultsPanel } from "@/components/tournament/ResultsPanel";
import { PayoutsPanel } from "@/components/tournament/PayoutsPanel";
import { PrintSheets, type PrintJob } from "@/components/tournament/PrintSheets";
import { RefreshFromEshoe } from "@/components/tournament/RefreshFromEshoe";
import { ScoresPanel } from "@/components/tournament/ScoresPanel";
import { StandingsPanel } from "@/components/tournament/StandingsPanel";
import { TeamsPanel } from "@/components/tournament/TeamsPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  dayLabel,
  emptyClass,
  isDoubles,
  placeEntrant,
  sanctionLooksValid,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";
import { useDeskTheme } from "@/hooks/use-desk-theme";
import { useTournamentDraft } from "@/lib/tournamentStore";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "setup", label: "Setup" },
  { id: "entries", label: "Entries" },
  { id: "draw", label: "Draw" },
  { id: "scores", label: "Scores" },
  { id: "standings", label: "Standings" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "send", label: "Send" },
  { id: "payouts", label: "Payouts" },
];

const TAB_IDS = new Set(TABS.map((entry) => entry.id));

const PAGE_STYLE_ID = "desk-print-page";

/**
 * The cards are the one landscape sheet: the desk adds the page rule while the
 * card sheet is up, and takes it away so the other sheets stay portrait.
 */
function setPageStyle(landscape: boolean) {
  document.getElementById(PAGE_STYLE_ID)?.remove();
  if (!landscape) return;
  const style = document.createElement("style");
  style.id = PAGE_STYLE_ID;
  style.textContent = "@page { size: letter landscape; margin: 10mm; }";
  document.head.append(style);
}

/**
 * One tournament's book.
 *
 * The tabs follow the order a director works in: set the event up, enter the
 * players from eShoe, build the draw, score it, read the standings, send the
 * class to eShoe.
 */
export default function Tournament() {
  const { id } = useParams<{ id: string }>();
  useDeskTheme();
  const { tournament, missing, change } = useTournamentDraft(id);
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTabState] = useState(() => {
    const wanted = searchParams.get("tab") ?? "";
    return TAB_IDS.has(wanted) ? wanted : "entries";
  });
  const setTab = (next: string) => {
    setTabState(next);
    const params = new URLSearchParams(searchParams);
    if (next === "entries") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true });
  };
  const [activeClassId, setActiveClassId] = useState("");
  const [newClassName, setNewClassName] = useState("");
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);

  // The browser clears the sheet when its print dialog closes. A browser that
  // stays silent leaves it ready, which does no harm: print hides the desk.
  useEffect(() => {
    const done = () => {
      setPrintJob(null);
      setPageStyle(false);
    };
    window.addEventListener("afterprint", done);
    return () => {
      window.removeEventListener("afterprint", done);
      setPageStyle(false);
    };
  }, []);

  const startPrint = (job: PrintJob) => {
    setPrintJob(job);
    // The cards are the only landscape sheet: two rows of two on a page.
    setPageStyle(job.kind === "cards");
    // One turn for the sheet to draw, then the print dialog.
    window.setTimeout(() => window.print(), 250);
  };

  if (missing || !tournament) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-sm text-muted-foreground">
          That tournament is not in this browser. It may have been deleted, or
          another machine saved it. Open a copy of the book on the desk.
        </p>
        <Button asChild variant="outline">
          <Link to="/tournaments">Back to the tournament desk</Link>
        </Button>
      </div>
    );
  }

  const activeClass =
    tournament.classes.find((klass) => klass.id === activeClassId) ??
    tournament.classes[0];

  const patch = (changes: Partial<Tournament>) =>
    change((current) => ({ ...current, ...changes }));

  const applyClass = (next: TournamentClass) =>
    change((current) => ({
      ...current,
      classes: current.classes.map((klass) =>
        klass.id === next.id ? next : klass,
      ),
    }));

  const nextClassName = () => {
    // A code already in the book must not come round again: two classes with
    // one code are the same class in eShoe, so one of them would vanish there.
    const used = new Set(
      tournament.classes.map((klass) => klass.name.trim().toUpperCase()),
    );
    for (let index = 0; index < 26; index += 1) {
      const letter = String.fromCharCode(65 + index);
      if (!used.has(letter)) return letter;
    }
    return `Class ${tournament.classes.length + 1}`;
  };

  const addClass = () => {
    const name = newClassName.trim() || nextClassName();
    const klass = emptyClass(name);
    change((current) => ({
      ...current,
      classes: [...current.classes, klass],
    }));
    setNewClassName("");
    setActiveClassId(klass.id);
    setTab("entries");
    toast(`Class ${name} added`);
  };

  const removeClass = (klass: TournamentClass) => {
    if (tournament.classes.length === 1) {
      toast.error("A tournament needs at least one class");
      return;
    }
    // The players are not deleted with the class: they go back on the entries
    // list, where the director can sort them again or take them out.
    change((current) => ({
      ...current,
      entries: [...current.entries, ...klass.entrants],
      classes: current.classes.filter((entry) => entry.id !== klass.id),
    }));
    if (activeClassId === klass.id) setActiveClassId("");
    toast(`Class ${klass.name} removed`);
  };

  // A doubles team is two players, so the count is people, not entries.
  const totalPlayers =
    tournament.entries.length +
    tournament.classes.reduce(
      (sum, klass) =>
        sum +
        klass.entrants.reduce(
          (count, entrant) =>
            count + Math.max(1, entrant.partners?.length ?? 0),
          0,
        ),
      0,
    );

  return (
    <>
      <div className="desk-screen min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4 sm:px-8">
          <Link
            to="/tournaments"
            className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
          >
            <img
              src="/logo.webp"
              alt="Tournament Desk"
              className="h-9 w-auto"
            />
            <ArrowLeft className="size-3.5" />
            Desk
          </Link>
          <span className="hidden text-[11px] uppercase tracking-[0.18em] text-muted-foreground sm:inline">
            Tournament book
          </span>
          <div className="ml-auto flex items-center gap-4 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" />
              Saved in this browser
            </span>
          </div>
        </div>
      </header>

      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="mx-auto w-full max-w-6xl px-5 pt-8 pb-24 sm:px-8 sm:pt-10"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-light tracking-tight sm:text-4xl">
                {tournament.name}
              </h1>
              {tournament.sanctionId ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "font-normal",
                    !sanctionLooksValid(tournament.sanctionId) &&
                      "border-warm/60 text-warm",
                  )}
                >
                  {tournament.sanctionId}
                </Badge>
              ) : null}
            </div>
            <p className="mt-2 text-[12px] uppercase tracking-[0.14em] text-muted-foreground">
              {[
                dayLabel(tournament.date),
                [tournament.city, tournament.state].filter(Boolean).join(", "),
                tournament.director ? `Director ${tournament.director}` : "",
                `${tournament.classes.length} class${tournament.classes.length === 1 ? "" : "es"} · ${totalPlayers} player${totalPlayers === 1 ? "" : "s"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <RefreshFromEshoe
            tournament={tournament}
            onLockChange={(locked) => patch({ locked })}
          />
        </div>

        <Tabs value={tab} onValueChange={setTab} className="mt-8">
          <TabsList className="w-full justify-start overflow-x-auto">
            {TABS.map((entry) => (
              <TabsTrigger
                key={entry.id}
                value={entry.id}
                className="flex-none px-3.5"
              >
                {entry.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="setup" className="mt-6 space-y-6">
            <div className="grid gap-4 border border-border/70 bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="setup-name">Name</Label>
                <Input
                  id="setup-name"
                  value={tournament.name}
                  onChange={(event) => patch({ name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-sanction">Sanction id</Label>
                <Input
                  id="setup-sanction"
                  value={tournament.sanctionId}
                  placeholder="03-16-001"
                  onChange={(event) => patch({ sanctionId: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-date">Date</Label>
                <Input
                  id="setup-date"
                  type="date"
                  value={tournament.date}
                  onChange={(event) => patch({ date: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-city">City</Label>
                <Input
                  id="setup-city"
                  value={tournament.city}
                  onChange={(event) => patch({ city: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-state">State</Label>
                <Input
                  id="setup-state"
                  value={tournament.state}
                  maxLength={2}
                  onChange={(event) =>
                    patch({ state: event.target.value.toUpperCase() })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-director">Director</Label>
                <Input
                  id="setup-director"
                  value={tournament.director}
                  onChange={(event) => patch({ director: event.target.value })}
                />
              </div>
            </div>

            <div>
              <h2 className="text-base font-medium tracking-tight">Classes</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                A class is one group playing its own round robin: A, B, C, or a
                distance class.
              </p>

              <ul className="mt-3 divide-y divide-border/70 border-y border-border/70">
                {tournament.classes.map((klass) => (
                  <li
                    key={klass.id}
                    className="flex flex-wrap items-center gap-3 py-3"
                  >
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="font-medium">Class {klass.name}</span>
                      <span className="ml-2 text-muted-foreground">
                        {isDoubles(klass) ? "doubles · " : ""}
                        {klass.entrants.length}{" "}
                        {isDoubles(klass)
                          ? klass.entrants.length === 1
                            ? "team"
                            : "teams"
                          : klass.entrants.length === 1
                            ? "player"
                            : "players"}{" "}
                        ·{" "}
                        {klass.games.length} games ·{" "}
                        {klass.shoes === null
                          ? "unlimited shoes"
                          : `${klass.shoes} shoes`}{" "}
                        ·{" "}
                        {klass.handicapPct > 0
                          ? `${klass.handicapPct}% handicap`
                          : "scratch"}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setActiveClassId(klass.id);
                        setTab("entries");
                      }}
                    >
                      Open
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      onClick={() => removeClass(klass)}
                      aria-label={`Remove class ${klass.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Input
                  value={newClassName}
                  onChange={(event) => setNewClassName(event.target.value)}
                  placeholder={nextClassName()}
                  maxLength={12}
                  className="h-9 w-32"
                  aria-label="New class code"
                />
                <Button size="sm" variant="outline" onClick={addClass}>
                  <Plus className="size-3.5" />
                  Add class
                </Button>
              </div>
            </div>

            <EshoeClasses tournament={tournament} onChange={patch} />
          </TabsContent>

          <TabsContent value="payouts" className="mt-6">
            <PayoutsPanel
              tournament={tournament}
              onChange={patch}
              onPrint={() => startPrint({ kind: "payouts" })}
            />
          </TabsContent>

          <TabsContent value="leaderboard" className="mt-6">
            {tournament.eshoeEventId.trim() ? (
              <LeaderboardBoard tournament={tournament} />
            ) : (
              <div className="border border-dashed border-border/70 px-6 py-14 text-center">
                <p className="text-sm text-muted-foreground">
                  This tournament has no eShoe event number yet.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Add it on the Send tab, then come back to the leaderboard.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-4"
                  onClick={() => setTab("send")}
                >
                  Open Send
                </Button>
              </div>
            )}
          </TabsContent>

          {activeClass &&
          tab !== "setup" &&
          tab !== "payouts" &&
          tab !== "leaderboard" ? (
            <>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                {tournament.classes.map((klass) => (
                  <button
                    key={klass.id}
                    type="button"
                    onClick={() => setActiveClassId(klass.id)}
                    className={cn(
                      "border px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] transition-colors",
                      klass.id === activeClass.id
                        ? "border-warm bg-warm text-background"
                        : "border-border/70 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    Class {klass.name}
                  </button>
                ))}

                <div className="ml-auto flex flex-wrap gap-2">
                  {tab === "entries" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startPrint({ kind: "lineup" })}
                    >
                      <Printer className="size-3.5" />
                      Print lineup
                    </Button>
                  ) : null}
                  {tab === "draw" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        startPrint({ kind: "cards", classId: activeClass.id })
                      }
                    >
                      <Printer className="size-3.5" />
                      Print round robin cards
                    </Button>
                  ) : null}
                  {tab === "scores" ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          startPrint({ kind: "results", classId: activeClass.id })
                        }
                      >
                        <Printer className="size-3.5" />
                        Print class results
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          startPrint({ kind: "results", classId: null })
                        }
                      >
                        <Printer className="size-3.5" />
                        Print all results
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>

              <TabsContent value="entries" className="mt-5 space-y-6">
                {isDoubles(activeClass) ? (
                  <>
                    <ClassSettings klass={activeClass} onChange={applyClass} />
                    <TeamsPanel klass={activeClass} onChange={applyClass} />
                  </>
                ) : (
                  <>
                    <EntryPool tournament={tournament} change={change} />
                    <ClassSettings klass={activeClass} onChange={applyClass} />
                    <EntriesPanel
                      klass={activeClass}
                      onChange={applyClass}
                      onReturn={(entrant) =>
                        change((current) =>
                          placeEntrant(current, entrant.id, null),
                        )
                      }
                    />
                  </>
                )}
              </TabsContent>

              <TabsContent value="draw" className="mt-5">
                <DrawPanel
                  tournament={tournament}
                  klass={activeClass}
                  onChange={applyClass}
                />
              </TabsContent>

              <TabsContent value="scores" className="mt-5">
                <ScoresPanel klass={activeClass} onChange={applyClass} />
              </TabsContent>

              <TabsContent value="standings" className="mt-5 space-y-6">
                <ClassSettings klass={activeClass} onChange={applyClass} />
                <StandingsPanel klass={activeClass} />
              </TabsContent>

              <TabsContent value="send" className="mt-5">
                <ResultsPanel
                  tournament={tournament}
                  klass={activeClass}
                  onChange={patch}
                />
              </TabsContent>
            </>
          ) : null}
        </Tabs>
      </motion.main>
      </div>

      {printJob ? (
        <div
          className={cn(
            "desk-print bg-white p-0 text-black",
            printJob.kind === "cards" && "print-cards",
          )}
        >
          <PrintSheets job={printJob} tournament={tournament} />
        </div>
      ) : null}
    </>
  );
}
