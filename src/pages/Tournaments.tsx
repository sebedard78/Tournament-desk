import { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CalendarDays,
  CloudDownload,
  Download,
  MapPin,
  Plus,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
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
import { DeskMark } from "@/components/tournament/DeskMark";
import { FolderBackup } from "@/components/tournament/FolderBackup";
import { PullSetupDialog } from "@/components/tournament/PullSetup";
import { useDeskTheme } from "@/hooks/use-desk-theme";
import { dayLabel, enteredPlayers, type Tournament } from "@/lib/tournament";
import {
  openACopy,
  saveACopy,
  useCreateTournament,
  useDeleteTournament,
  usePullIntoBook,
  useTournaments,
} from "@/lib/tournamentStore";

/**
 * The tournament desk.
 *
 * The book is kept in this browser, and one file moves it to another machine.
 * The players inside it come live from eShoe, so there is no member list to
 * keep.
 */
export default function Tournaments() {
  useDeskTheme();
  const tournaments = useTournaments();
  const createDesk = useCreateTournament();
  const pullIntoBook = usePullIntoBook();
  const removeDesk = useDeleteTournament();
  const navigate = useNavigate();
  const filePicker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [pullOpen, setPullOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Tournament | null>(null);

  const [name, setName] = useState("");
  const [sanctionId, setSanctionId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [director, setDirector] = useState("");

  const create = () => {
    if (!name.trim()) {
      toast.error("Give the tournament a name");
      return;
    }
    const id = createDesk({ name, sanctionId, date, city, state, director });
    setOpen(false);
    setName("");
    setSanctionId("");
    setCity("");
    setState("");
    setDirector("");
    navigate(`/tournament/${id}`);
  };

  /** Write the whole book to one file, so it can move to another machine. */
  const saveCopy = () => {
    const url = URL.createObjectURL(saveACopy());
    const link = document.createElement("a");
    link.href = url;
    link.download = `tournaments-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("Saved a copy of the book", {
      description: "Put the file in Google Drive, or send it to the other machine.",
    });
  };

  const openCopy = async (file: File) => {
    try {
      const { added, replaced } = openACopy(await file.text());
      toast("Opened the copy", {
        description: `${added} new tournament${added === 1 ? "" : "s"}, ${replaced} updated from the file.`,
      });
    } catch {
      toast.error("That file does not hold a tournament book");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4 sm:px-8">
          {/* This desk is its own program: it does not borrow the scoreboard's
              name or its navigation. */}
          <Link
            to="/tournaments"
            className="flex items-center gap-3 text-[13px] font-medium uppercase tracking-[0.34em]"
          >
            <DeskMark className="size-9" />
            Tournament desk
          </Link>
          <span className="hidden text-[11px] uppercase tracking-[0.18em] text-muted-foreground md:inline">
            NHPA tournament book
          </span>
        </div>
      </header>

      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="mx-auto w-full max-w-6xl px-5 pt-12 pb-20 sm:px-8 sm:pt-16"
      >
        <p className="text-[11px] uppercase tracking-[0.18em] text-warm">
          NHPA tournament book
        </p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-light tracking-tight sm:text-5xl">
              Run a tournament.
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-7 text-muted-foreground">
              Classes, a round robin and the standings sheet, the way HSMaster
              did it. Players are searched in eShoe when you enter them — this
              app keeps no player profiles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={filePicker}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void openCopy(file);
              }}
            />
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => filePicker.current?.click()}
            >
              <Upload className="size-4" />
              Open a copy
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={saveCopy}
              disabled={tournaments.length === 0}
            >
              <Download className="size-4" />
              Save a copy
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => setPullOpen(true)}
            >
              <CloudDownload className="size-4" />
              Pull from eShoe
            </Button>
            <Button onClick={() => setOpen(true)} className="gap-2">
              <Plus className="size-4" />
              New tournament
            </Button>
          </div>
        </div>

        {tournaments.length === 0 ? (
          <div className="mt-12 border border-dashed border-border/70 px-6 py-14 text-center">
            <Trophy className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-4 text-sm text-muted-foreground">
              No tournament yet.
            </p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Saved in this browser · use Open a copy to read a book from a file
            </p>
          </div>
        ) : (
          <ul className="mt-10 divide-y divide-border/70 border-y border-border/70">
            {tournaments.map((tournament) => {
              const players = enteredPlayers(tournament).length;
              return (
                <li key={tournament.id}>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
                    <Link
                      to={`/tournament/${tournament.id}`}
                      className="min-w-0 flex-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-lg font-medium tracking-tight">
                          {tournament.name}
                        </h2>
                        {tournament.sanctionId ? (
                          <Badge variant="outline" className="font-normal">
                            {tournament.sanctionId}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <CalendarDays className="size-3.5" />
                          {dayLabel(tournament.date)}
                        </span>
                        {tournament.city || tournament.state ? (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="size-3.5" />
                            {[tournament.city, tournament.state]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        ) : null}
                        <span>
                          {tournament.classes.length} class
                          {tournament.classes.length === 1 ? "" : "es"} ·{" "}
                          {players} player{players === 1 ? "" : "s"}
                        </span>
                      </div>
                    </Link>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9 text-muted-foreground hover:text-destructive"
                        onClick={() => setPendingDelete(tournament)}
                        aria-label={`Delete ${tournament.name}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => navigate(`/tournament/${tournament.id}`)}
                      >
                        Open
                        <ArrowRight className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <FolderBackup />
      </motion.main>

      <PullSetupDialog
        open={pullOpen}
        onOpenChange={setPullOpen}
        onCreate={(setup, signed) => {
          const { id, updated } = pullIntoBook(setup, signed);
          setPullOpen(false);
          toast(
            updated
              ? `Updated ${setup.name || "the tournament"} from eShoe`
              : `Added ${setup.name || "the tournament"} from eShoe`,
          );
          navigate(`/tournament/${id}`);
        }}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="tracking-tight">New tournament</DialogTitle>
            <DialogDescription>
              Only the name is required. The sanction id is what NHPA prints on
              the sheet.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="t-name">Name</Label>
              <Input
                id="t-name"
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Oregon State Doubles"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="t-sanction">Sanction id</Label>
                <Input
                  id="t-sanction"
                  value={sanctionId}
                  onChange={(event) => setSanctionId(event.target.value)}
                  placeholder="03-16-001"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-date">Date</Label>
                <Input
                  id="t-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-city">City</Label>
                <Input
                  id="t-city"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-state">State</Label>
                <Input
                  id="t-state"
                  value={state}
                  maxLength={2}
                  onChange={(event) => setState(event.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-director">Director</Label>
              <Input
                id="t-director"
                value={director}
                onChange={(event) => setDirector(event.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={create}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(next) => {
          if (!next) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {pendingDelete?.name ?? "this tournament"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Every class, entry and score in it goes with it. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) removeDesk(pendingDelete.id);
                setPendingDelete(null);
                toast("Tournament deleted");
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
