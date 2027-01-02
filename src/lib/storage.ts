import { dropKept, readKept, writeKept } from "@/core/kept";
import { Store, town } from "@/core/store";
import { readTown } from "@/core/doc/townFile";
import type { TownDoc } from "@/core/doc/types";

// Autosave in IndexedDB: the open town in "state", imported .glb files in
// "assets". Nothing leaves the browser.

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("town-builder", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("state");
      r.result.createObjectStore("assets");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

let db: Promise<IDBDatabase> | null = null;
const request = async <T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
) => {
  const d = await (db ??= open());
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const r = run(tx.objectStore(store));
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
};

export type SaveState = "saved" | "saving" | "off";
export const saveState = new Store<SaveState>("saved");

/** Holds a town with changes that IndexedDB may not have got, since a page that closes can't wait for it. */
const LATEST = "latest-town";

export const loadTown = async (): Promise<TownDoc | null> => {
  try {
    const latest = readKept(LATEST);
    if (latest) return readTown(latest).doc;
  } catch {
    // Damaged. The one in IndexedDB is at most a moment older.
  }
  const raw = await request("state", "readonly", (s) => s.get("town"));
  return raw ? readTown(raw).doc : null;
};

export const putAsset = (id: string, bytes: Uint8Array) =>
  request("assets", "readwrite", (s) => s.put(bytes, id));
export const getAsset = (id: string): Promise<Uint8Array | undefined> =>
  request("assets", "readonly", (s) => s.get(id));
/** Drops imported files no town uses any more. Run at start-up, when undo can't need them. */
export const cleanAssets = async (keep: string[]) => {
  for (const key of await request("assets", "readonly", (s) => s.getAllKeys()))
    if (!keep.includes(String(key))) await request("assets", "readwrite", (s) => s.delete(key));
};

/**
 * Saves every change shortly after it happens, and at once when the page is
 * left. `now` saves the town as it is, too.
 */
export const startAutosave = (now: boolean) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = now;
  const save = async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    try {
      await request("state", "readwrite", (s) => s.put(town.get(), "town"));
      if (dirty) return;
      saveState.set("saved");
      dropKept(LATEST);
    } catch {
      saveState.set("off");
    }
  };
  const stop = town.subscribe(() => {
    dirty = true;
    if (saveState.get() !== "off") saveState.set("saving");
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  });
  const leave = () => {
    if (saveState.get() === "saving") writeKept(LATEST, town.get());
    void save();
  };
  const hide = () => void (document.visibilityState === "hidden" && leave());
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", leave);
  void save();
  return () => {
    stop();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", leave);
  };
};
