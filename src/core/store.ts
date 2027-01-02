import { produce } from "immer";
import { useSyncExternalStore } from "react";
import { emptyTown, type TownDoc } from "./doc/types";

/** A value with listeners, readable from React (useStore) and from the render loop (get). */
export class Store<T> {
  private readonly listeners = new Set<() => void>();
  constructor(private value: T) {}
  get = () => this.value;
  set = (next: T) => {
    if (Object.is(next, this.value)) return;
    this.value = next;
    for (const l of [...this.listeners]) l();
  };
  patch = (part: Partial<T>) => {
    const keys = Object.keys(part) as (keyof T)[];
    if (keys.some((k) => !Object.is(part[k], this.value[k]))) this.set({ ...this.value, ...part });
  };
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
}

export const useStore = <T, S = T>(
  store: Store<T>,
  select: (v: T) => S = (v) => v as unknown as S,
): S => useSyncExternalStore(store.subscribe, () => select(store.get()));

const HISTORY = 100;

/**
 * The open town with undo. Documents are immutable: edit() runs a recipe on
 * an immer draft, and parts it doesn't touch keep their identity, which is
 * how the 3D view knows what to rebuild.
 */
export class TownStore extends Store<TownDoc> {
  private past: TownDoc[] = [];
  private future: TownDoc[] = [];
  private stroke: TownDoc | null = null;
  /** Towns as they were when another one was opened. */
  private readonly left = new WeakSet<TownDoc>();

  constructor() {
    super(emptyTown());
  }

  edit = (recipe: (draft: TownDoc) => void) => {
    const before = this.get();
    const after = produce(before, (d) => void recipe(d));
    if (after === before) return;
    if (!this.stroke) this.remember(before);
    this.set(after);
  };

  /** An edit that isn't an undo step, such as the time of day. */
  tweak = (recipe: (draft: TownDoc) => void) =>
    this.set(produce(this.get(), (d) => void recipe(d)));

  /** Groups every edit until endStroke() into one undo step. */
  beginStroke = () => {
    this.stroke ??= this.get();
  };
  endStroke = () => {
    const from = this.stroke;
    this.stroke = null;
    if (from && from !== this.get()) this.remember(from);
  };
  cancelStroke = () => {
    const from = this.stroke;
    this.stroke = null;
    if (from) this.set(this.keep(from));
  };

  /** Opens another town. Undo brings the old one back. */
  open = (doc: TownDoc) => {
    this.stroke = null;
    this.remember(this.get());
    this.left.add(this.get());
    this.set(doc);
  };
  /** First load: nothing to go back to. */
  init = (doc: TownDoc) => {
    this.past = [];
    this.future = [];
    this.set(doc);
  };

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo = () => {
    this.endStroke();
    const doc = this.past.pop();
    if (!doc) return;
    this.future.push(this.get());
    this.step(doc);
  };
  redo = () => {
    const doc = this.future.pop();
    if (!doc) return;
    this.past.push(this.get());
    this.step(doc);
  };

  /** Undo and redo: the time and the weather stay, unless it goes to another town. */
  private step(doc: TownDoc) {
    if (this.left.has(doc)) {
      this.left.add(this.get());
      this.set(doc);
    } else this.set(this.keep(doc));
  }
  private keep(doc: TownDoc): TownDoc {
    const { settings } = this.get();
    return doc.settings === settings ? doc : { ...doc, settings };
  }

  private remember(doc: TownDoc) {
    this.past.push(doc);
    if (this.past.length > HISTORY) this.past.shift();
    this.future = [];
  }
}

export const town = new TownStore();

export type Selection =
  | { kind: "object"; id: string }
  | { kind: "node"; id: string }
  | { kind: "edge"; id: string }
  | { kind: "walk"; id: string }
  | { kind: "water"; id: string }
  | { kind: "jetty"; id: string }
  /** A part of the building that is being modelled inside. */
  | { kind: "inside"; id: string }
  | null;

export type PlayMode = "build" | "walk" | "fps" | "drive" | "fly";

/** Whether a drag uses the tool: for one drawing, until turned off, or not at all. */
export type Armed = "off" | "once" | "keep";

export type Ui = {
  tool: string;
  /** Off by default: a drag moves the view, whatever tool is picked. */
  armed: Armed;
  /** Shift is down, which arms the tool for as long as it is held. */
  shift: boolean;
  mode: PlayMode;
  selection: Selection;
  panel: "town" | "view" | "weather" | null;
  /** The building that is being modelled inside, and the floor that shows. */
  inside: { id: string; level: number } | null;
  /** Cuts the walls down while modelling inside. */
  lowWalls: boolean;
  /** Height above the ground that streets are drawn at. */
  level: number;
  grid: number;
  snap: boolean;
  underground: boolean;
  retro: boolean;
  shadows: boolean;
  sound: boolean;
  /** Loudness, from 0 to 1. */
  volume: number;
  /** Whether an exported .glb has the water's surface. */
  exportWater: boolean;
  toast: { text: string; id: number } | null;
  /** Live note next to the tool panel, such as a street's length and slope. */
  hint: string;
};

const SAVED: (keyof Ui)[] = ["grid", "snap", "retro", "shadows", "sound", "volume", "exportWater"];
const KEY = "town-builder:ui";

const loadUi = (): Partial<Ui> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};

export const ui = new Store<Ui>({
  tool: "street",
  armed: "off",
  shift: false,
  mode: "build",
  selection: null,
  panel: null,
  inside: null,
  lowWalls: false,
  level: 0,
  grid: 4,
  snap: true,
  underground: false,
  retro: false,
  shadows: true,
  sound: true,
  volume: 0.7,
  exportWater: true,
  toast: null,
  hint: "",
  ...(typeof localStorage === "undefined" ? {} : loadUi()),
});

ui.subscribe(() => {
  const now = ui.get();
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, now[k]]))));
  } catch {
    // Private windows may refuse storage; the settings just aren't remembered.
  }
});

/** Whether a drag goes to the tool instead of the view. */
export const isDrawing = (u: Ui) => u.armed !== "off" || u.shift;

let toastId = 0;
export const toast = (text: string) => ui.patch({ toast: { text, id: ++toastId } });

/** Starts modelling inside a building. */
export const goInside = (id: string, level = 0) =>
  ui.patch({ inside: { id, level }, tool: "inside-select", selection: null, panel: null });
/** Back to the town, with the building picked. */
export const leaveInside = () => {
  const { inside } = ui.get();
  if (inside)
    ui.patch({ inside: null, tool: "select", selection: { kind: "object", id: inside.id } });
};
