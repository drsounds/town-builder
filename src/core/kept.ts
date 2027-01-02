import { Store } from "./store";

// What the app remembers by itself, as in drsounds/soarfulness: every setting
// is written to localStorage when it changes, and is there again next time.
// The town is in IndexedDB (lib/storage.ts), and the place where you left off
// in lib/session.ts.

const PREFIX = "town-builder:";

export const readKept = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? "null");
  } catch {
    // Private windows and some frames refuse storage; nothing is remembered then.
    return null;
  }
};
export const writeKept = (key: string, value: unknown) => {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // See above, or the storage is full.
  }
};

export const dropKept = (key: string) => {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing was kept.
  }
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The saved value over the usual one. Fields that are new, gone or of another type are ignored. */
export const mergeKept = <T>(usual: T, saved: unknown): T => {
  if (!isRecord(usual)) return typeof saved === typeof usual ? (saved as T) : usual;
  if (!isRecord(saved)) return usual;
  const out: Record<string, unknown> = { ...usual };
  for (const k of Object.keys(usual))
    if (k in saved && typeof saved[k] === typeof usual[k]) out[k] = saved[k];
  return out as T;
};

/**
 * A store that is remembered under its name. Use it for the settings of every
 * tool. Only fields that `usual` has are kept. Take another name when an option
 * that someone may have picked goes away.
 */
export const kept = <T>(name: string, usual: T): Store<T> => {
  const store = new Store<T>(mergeKept(usual, readKept(name)));
  store.subscribe(() => writeKept(name, mergeKept(usual, store.get())));
  return store;
};
