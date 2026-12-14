import { useEffect, useState } from "react";
import { FolderOpen, Link2Off, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FOLDER_FILE,
  chooseFolder,
  folderPickerWorks,
  saveToFolderNow,
  scheduleFolderSave,
  stopFolderCopy,
  useFolderState,
} from "@/lib/folderBackup";
import { useTournaments } from "@/lib/tournamentStore";

/** Mounted once for every page, so a change inside a tournament is saved too. */
export function FolderAutoSave() {
  const tournaments = useTournaments();
  const stamp = tournaments
    .map((tournament) => `${tournament.id}:${tournament.updatedAt}`)
    .join("|");

  useEffect(() => {
    scheduleFolderSave();
  }, [stamp]);

  return null;
}

function when(at: number | null): string {
  if (!at) return "Not saved yet";
  const date = new Date(at);
  return `Saved ${date.toLocaleDateString()} at ${date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

/** The copy that saves itself: one file in a folder the director picks once. */
export function FolderBackup() {
  const folder = useFolderState();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const pickerWorks = folderPickerWorks();

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try {
      await work();
      setNote("");
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy("");
    }
  };

  return (
    <section id="backup" className="mt-12 border border-border/70 p-5">
      <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
        Keep a copy
      </h2>
      <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted-foreground">
        The book lives in this browser. Pick a folder once and the desk writes {FOLDER_FILE} into
        it a few seconds after each change, so a cleared browser or a lost laptop does not take the
        tournament with it. Choose the folder the Google Drive app keeps on this computer, and the
        copy also reaches Drive.
      </p>

      {folder.needsPermission ? (
        <p className="mt-4 border-l-2 border-warm bg-warm/10 px-3 py-2 text-[12px]">
          The browser needs your OK for the folder again after a restart. Press “Save now”.
        </p>
      ) : null}

      {!pickerWorks ? (
        <p className="mt-4 text-[12px] text-muted-foreground">
          This browser cannot pick a folder. Open the desk in Chrome or Edge, or press “Save a copy”
          at the end of a tournament.
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => void run("folder", chooseFolder)}
            disabled={busy === "folder"}
          >
            <FolderOpen className="size-4" />
            {busy === "folder" ? "Opening…" : folder.folderName ? "Change folder" : "Choose a folder"}
          </Button>
          {folder.folderName ? (
            <>
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => void run("save", saveToFolderNow)}
                disabled={busy === "save"}
              >
                <RefreshCw className="size-4" />
                {busy === "save" ? "Saving…" : "Save now"}
              </Button>
              <Button variant="ghost" className="gap-2" onClick={() => void stopFolderCopy()}>
                <Link2Off className="size-4" />
                Stop
              </Button>
            </>
          ) : null}
        </div>
      )}

      {folder.folderName ? (
        <p className="mt-3 text-[12px] text-muted-foreground">
          Folder “{folder.folderName}” · {when(folder.lastSavedAt)}
          {folder.lastBytes ? ` · ${Math.max(1, Math.round(folder.lastBytes / 1024))} KB` : ""}
        </p>
      ) : null}
      {folder.lastError ? (
        <p className="mt-3 border-l-2 border-destructive bg-destructive/10 px-3 py-2 text-[12px]">
          {folder.lastError}
        </p>
      ) : null}
      {note ? (
        <p className="mt-3 border-l-2 border-border bg-muted/40 px-3 py-2 text-[12px]">{note}</p>
      ) : null}
    </section>
  );
}
