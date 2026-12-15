import { useMemo, useState } from "react";
import { ClipboardCopy, Loader2, Send } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postResults } from "@/lib/eshoePlayers";
import {
  resultsPayload,
  scoredGames,
  standings,
  type Tournament,
  type TournamentClass,
} from "@/lib/tournament";

/**
 * Send one class to eShoe.
 *
 * The body is HSMaster's own (`POST /api/eventresults`): every value a string,
 * `PrevGamePercent` null. It carries only what the event needs — id, name,
 * totals and place — so nothing from a player's profile leaves this device.
 */
export function ResultsPanel({
  tournament,
  klass,
  onChange,
}: {
  tournament: Tournament;
  klass: TournamentClass;
  onChange: (patch: Partial<Tournament>) => void;
}) {
  const [posting, setPosting] = useState(false);
  const [askPost, setAskPost] = useState(false);

  const payload = useMemo(
    () => resultsPayload(tournament, klass),
    [tournament, klass],
  );
  const rows = standings(klass);
  const scored = scoredGames(klass);
  const ready = Boolean(tournament.eshoeEventId.trim() && tournament.eshoeToken.trim());

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      toast.success("Results copied as JSON");
    } catch {
      toast.error("This browser blocked the clipboard");
    }
  };

  const post = async () => {
    setPosting(true);
    try {
      const answer = await postResults(payload);
      toast.success("eShoe took the results", {
        description: answer.slice(0, 180),
      });
    } catch (caught) {
      toast.error("eShoe did not take the results", {
        description: caught instanceof Error ? caught.message : undefined,
      });
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-medium tracking-tight">
          Send class {klass.name || "—"} to eShoe
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {payload.Players.length} player
          {payload.Players.length === 1 ? "" : "s"}, {scored} scored game
          {scored === 1 ? "" : "s"}. Each class goes on its own, the way HSMaster
          posted it.
        </p>
      </div>

      <div className="grid gap-4 border border-border/70 bg-card p-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="eshoe-event">eShoe event id</Label>
          <Input
            id="eshoe-event"
            value={tournament.eshoeEventId}
            inputMode="numeric"
            placeholder="e.g. 4826006"
            onChange={(event) =>
              onChange({ eshoeEventId: event.target.value })
            }
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eshoe-token">Posting token</Label>
          <Input
            id="eshoe-token"
            value={tournament.eshoeToken}
            placeholder="The token eShoe gave you"
            onChange={(event) => onChange({ eshoeToken: event.target.value })}
          />
          <p className="text-[11px] leading-4 text-muted-foreground">
            Stored with this tournament. Anyone who can open it can read the
            token, so share the tournament link with care.
          </p>
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            What will be sent
          </h3>
          <Button size="sm" variant="outline" onClick={() => void copy()}>
            <ClipboardCopy className="size-3.5" />
            Copy JSON
          </Button>
        </div>
        <pre className="max-h-72 overflow-auto border border-border/70 bg-muted/40 p-3 text-[11px] leading-5 text-muted-foreground">
          {JSON.stringify(payload, null, 2)}
        </pre>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={!ready || rows.length === 0 || posting}
          onClick={() => setAskPost(true)}
        >
          {posting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          Post results
        </Button>
        {!ready ? (
          <p className="text-[12px] text-muted-foreground">
            Fill in the event id and token that eShoe gave this tournament.
          </p>
        ) : null}
      </div>

      <AlertDialog open={askPost} onOpenChange={setAskPost}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Post class {klass.name || "—"} to eShoe?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {payload.Players.length} player
              {payload.Players.length === 1 ? "" : "s"} and their totals go to
              event {tournament.eshoeEventId}. eShoe has no undo for this.
              Check the JSON above first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={() => void post()}>
              Post to eShoe
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
