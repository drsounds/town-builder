import { Store } from "../store";

/** Buttons and stick the on-screen controls write to (components/PlayHud.tsx). */
export const touchPad = new Store({ x: 0, y: 0, jump: false, brake: false });
export const isTouch = () =>
  typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

/** Keyboard and touch as one set of axes. */
export class Input {
  private readonly keys = new Set<string>();
  lookX = 0;
  lookY = 0;
  onKey: (code: string) => void = () => {};

  constructor() {
    window.addEventListener("keydown", this.down);
    window.addEventListener("keyup", this.up);
    window.addEventListener("blur", this.clear);
  }
  private down = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
    if (e.ctrlKey || e.metaKey) return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (!e.repeat) this.onKey(e.code);
    this.keys.add(e.code);
  };
  private up = (e: KeyboardEvent) => void this.keys.delete(e.code);
  private clear = () => this.keys.clear();

  has = (...codes: string[]) => codes.some((c) => this.keys.has(c));
  private axis = (plus: string[], minus: string[]) =>
    (this.has(...plus) ? 1 : 0) - (this.has(...minus) ? 1 : 0);

  get x() {
    return Math.max(
      -1,
      Math.min(1, this.axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]) + touchPad.get().x),
    );
  }
  /** Forward is positive. */
  get y() {
    return Math.max(
      -1,
      Math.min(1, this.axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]) + touchPad.get().y),
    );
  }
  get run() {
    return (
      this.has("ShiftLeft", "ShiftRight") || Math.hypot(touchPad.get().x, touchPad.get().y) > 0.95
    );
  }
  get jump() {
    return this.has("Space") || touchPad.get().jump;
  }
  get brake() {
    return this.has("Space") || touchPad.get().brake;
  }
  get lift() {
    return (
      this.axis(["KeyE", "Space"], ["KeyQ", "KeyC"]) +
      (touchPad.get().jump ? 1 : 0) -
      (touchPad.get().brake ? 1 : 0)
    );
  }

  look(dx: number, dy: number) {
    this.lookX += dx;
    this.lookY += dy;
  }
  takeLook() {
    const r = [this.lookX, this.lookY] as const;
    this.lookX = this.lookY = 0;
    return r;
  }

  dispose() {
    window.removeEventListener("keydown", this.down);
    window.removeEventListener("keyup", this.up);
    window.removeEventListener("blur", this.clear);
    touchPad.set({ x: 0, y: 0, jump: false, brake: false });
  }
}
