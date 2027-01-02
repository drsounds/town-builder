import type { AppRegistry } from "@/core/apps/registry";
import type { Engine, KeptCamera } from "@/core/engine/Engine";
import { mergeKept, readKept, writeKept } from "@/core/kept";
import type { KeptPlay } from "@/core/play/PlayMode";
import { clock } from "@/core/sky/clock";
import { ui, UI_SETTINGS, type Ui } from "@/core/store";

// Where you left off: the view, the tool, the open building and panel, and a
// walk or drive through the town. The same split as in drsounds/soarfulness,
// where the camera is saved apart from the settings, now and then and at once
// when the page is left.

/** What you were doing. An armed tool isn't here: nobody wants to draw with the first touch. */
const WORK = [
  "tool",
  "selection",
  "panel",
  "inside",
  "lowWalls",
  "level",
  "underground",
] as const satisfies (keyof Ui)[];

type Work = Pick<Ui, (typeof WORK)[number]>;
export type Session = {
  v: 1;
  work: Work;
  camera: KeptCamera;
  play: KeptPlay | null;
  /** The town's clock, in milliseconds. */
  time: number;
};

const pick = <T, K extends keyof T>(from: T, keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, from[k]])) as Pick<T, K>;

/** No number has gone missing: JSON turns a broken one into null. */
const whole = (v: unknown): boolean =>
  typeof v === "object" ? v !== null && Object.values(v).every(whole) : v !== undefined;

export const readSession = (raw: unknown, registry: AppRegistry): Session | null => {
  const s = raw as Session | null;
  if (s?.v !== 1 || !s.work || !whole(s.camera) || !whole(s.time)) return null;
  // An app that is gone by now.
  const tool = registry.get(s.work.tool)?.manifest;
  if (tool?.kind !== "tool" || (tool.scope === "inside") !== !!s.work.inside) return null;
  const play = s.play && whole(s.play) && registry.get(s.play.mode) ? s.play : null;
  return { ...s, play };
};
export const loadSession = (registry: AppRegistry) => readSession(readKept("session"), registry);

/** Puts the tool, the panels, the view and the clock back. */
export const resumeWork = (engine: Engine, { work, camera, time }: Session) => {
  ui.patch(pick(work, WORK));
  // After the building has opened, which moves the camera.
  engine.returnTo(camera);
  clock.go(time);
};
/** Goes on with a walk or drive, unless one has begun already. */
export const resumePlay = (engine: Engine, { play }: Session) => {
  if (play && ui.get().mode === "build") engine.resume(play);
};

/** Brings back the settings in `ui`, and remembers them from now on. */
export const keepSettings = () => {
  ui.patch(mergeKept(pick(ui.get(), UI_SETTINGS), readKept("ui")));
  return ui.subscribe(() => writeKept("ui", pick(ui.get(), UI_SETTINGS)));
};

/** Saves where you are every second, and when the page is left. */
export const startKeeping = (engine: Engine) => {
  let last = "";
  const save = () => {
    const now: Session = {
      v: 1,
      work: pick(ui.get(), WORK),
      ...engine.whereabouts,
      time: clock.now,
    };
    const text = JSON.stringify(now);
    if (text === last) return;
    last = text;
    writeKept("session", now);
  };
  const hide = () => void (document.visibilityState === "hidden" && save());
  const timer = setInterval(save, 1000);
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", save);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", save);
  };
};
