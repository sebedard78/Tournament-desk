/**
 * A copy of the tournament book in a folder on this computer.
 *
 * Chrome and Edge can let a page write into a folder the user picks once. The
 * desk then writes `tournament-desk-backup.json` there a few seconds after each
 * change. Pick the Google Drive folder that the Drive app keeps on the computer,
 * and the copy also goes up to Drive — with no sign-in and no key.
 *
 * The folder handle lives in IndexedDB, because a handle is not text and cannot
 * go in `localStorage`.
 */
import { useSyncExternalStore } from "react";
import { saveACopy } from "./tournamentStore";

export const FOLDER_FILE = "tournament-desk-backup.json";

const KEY = "ringer.folder.v1";
const DB_NAME = "ringer-desk-files";
const STORE = "handles";
const HANDLE = "backup-folder";

export type FolderState = {
  folderName: string;
  lastSavedAt: number | null;
  lastBytes: number;
  lastError: string;
  needsPermission: boolean;
};

const EMPTY: FolderState = {
  folderName: "",
  lastSavedAt: null,
  lastBytes: 0,
  lastError: "",
  needsPermission: false,
};

type Writable = { write: (text: string) => Promise<void>; close: () => Promise<void> };
type DirHandle = {
  name: string;
  queryPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<{ createWritable: () => Promise<Writable> }>;
};

let cache: FolderState | null = null;
const listeners = new Set<() => void>();

function read(): FolderState {
  if (cache) return cache;
  let next = { ...EMPTY };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) next = { ...next, ...(JSON.parse(raw) as Partial<FolderState>) };
  } catch {
    // A broken blob must not stop the app.
  }
  cache = next;
  return cache;
}

function write(patch: Partial<FolderState>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // No room to store the setting; it holds for this visit only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFolderState(): FolderState {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Do the older browsers that have no folder picker hide the offer? */
export function folderPickerWorks(): boolean {
  return (
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
    "function"
  );
}

/* ------------------------------------------------------------- the handle */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("The browser did not open its file store."));
  });
}

async function keepHandle(handle: DirHandle | null): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    if (handle) store.put(handle, HANDLE);
    else store.delete(HANDLE);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error("The browser did not keep the folder."));
  });
  db.close();
}

/** The folder picked in this visit, in case the browser will not keep the handle. */
let liveHandle: DirHandle | null = null;

async function heldHandle(): Promise<DirHandle | null> {
  if (liveHandle) return liveHandle;
  const db = await openDb();
  const handle = await new Promise<DirHandle | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(HANDLE);
    request.onsuccess = () => resolve((request.result as DirHandle | undefined) ?? null);
    request.onerror = () => reject(new Error("The browser did not read the folder."));
  });
  db.close();
  return handle;
}

async function allowed(handle: DirHandle, ask: boolean): Promise<boolean> {
  try {
    if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") return true;
    if (!ask) return false;
    return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

async function writeBook(handle: DirHandle): Promise<number> {
  const text = await saveACopy().text();
  const count = (JSON.parse(text) as { tournaments?: unknown[] }).tournaments?.length ?? 0;
  if (count === 0) {
    throw new Error("The book is empty. The copy in the folder was left as it is.");
  }
  const file = await handle.getFileHandle(FOLDER_FILE, { create: true });
  const stream = await file.createWritable();
  await stream.write(text);
  await stream.close();
  return new Blob([text]).size;
}

/* ------------------------------------------------------------- the actions */

/** Pick the folder. Needs a press, because the browser asks you. */
export async function chooseFolder(): Promise<void> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (options?: {
        id?: string;
        mode?: "readwrite";
      }) => Promise<DirHandle>;
    }
  ).showDirectoryPicker;
  if (!picker) throw new Error("This browser cannot pick a folder. Use Chrome or Edge.");

  try {
    const handle = await picker({ id: "tournament-desk-backup", mode: "readwrite" });
    const ok = await allowed(handle, true);
    if (!ok) throw new Error("The folder was not allowed. The copy was not made.");
    const bytes = await writeBook(handle);
    liveHandle = handle;
    // A browser that will not keep the handle still saves for this visit.
    await keepHandle(handle).catch(() => {});
    write({
      folderName: handle.name,
      lastSavedAt: Date.now(),
      lastBytes: bytes,
      lastError: "",
      needsPermission: false,
    });
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    if (/abort/i.test(problem) || /cancel/i.test(problem)) return;
    write({ lastError: problem });
    throw error;
  }
}

/** Write the copy now. Needs a press the first time after a browser restart. */
export async function saveToFolderNow(): Promise<void> {
  const handle = await heldHandle();
  if (!handle) throw new Error("Choose a folder first.");
  if (!(await allowed(handle, true))) {
    write({ needsPermission: true, lastError: "The browser needs your OK for the folder again." });
    throw new Error("The folder was not allowed.");
  }
  try {
    const bytes = await writeBook(handle);
    write({
      folderName: handle.name,
      lastSavedAt: Date.now(),
      lastBytes: bytes,
      lastError: "",
      needsPermission: false,
    });
  } catch (error) {
    write({ lastError: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

export async function stopFolderCopy(): Promise<void> {
  liveHandle = null;
  await keepHandle(null).catch(() => {});
  write({ folderName: "", lastSavedAt: null, lastBytes: 0, lastError: "", needsPermission: false });
}

/* -------------------------------------------------------------- auto save */

let timer: number | null = null;
let running = false;

/** Write a few seconds after the last change, without a window or a press. */
export function scheduleFolderSave() {
  if (!read().folderName) return;
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void runFolderSave();
  }, 4000);
}

async function runFolderSave() {
  if (running) return;
  running = true;
  try {
    const handle = await heldHandle();
    if (!handle) return;
    // Without a press the browser may refuse; the panel then asks for one.
    if (!(await allowed(handle, false))) {
      write({ needsPermission: true });
      return;
    }
    const bytes = await writeBook(handle);
    write({ lastSavedAt: Date.now(), lastBytes: bytes, lastError: "", needsPermission: false });
  } catch (error) {
    write({ lastError: error instanceof Error ? error.message : String(error) });
  } finally {
    running = false;
  }
}
