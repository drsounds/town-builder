import { Store, town, type TownStore } from "../store";
import { DEFAULT_TIME, MINUTE, parseTime, writeTime } from "./calendar";

/**
 * The town's running clock. The town keeps the time it was last set to or
 * saved at, and the clock goes on from there while the town is open. It is
 * apart from the town so that a running clock isn't an edit every frame.
 */
export class TownClock {
  private set = "";
  private ms = parseTime(DEFAULT_TIME)!;
  /** The minute that shows, for the HUD. */
  readonly minute = new Store(this.ms);

  constructor(private readonly town: TownStore) {}

  /** Milliseconds, see calendar.ts. */
  get now() {
    const { time } = this.town.get().settings;
    if (time !== this.set) {
      this.set = time;
      this.ms = parseTime(time) ?? parseTime(DEFAULT_TIME)!;
    }
    return this.ms;
  }

  /** Lets real seconds pass. */
  tick(seconds: number) {
    const next = this.now + seconds * 1000 * this.town.get().settings.clockSpeed;
    // At the end of the calendar the clock stops.
    if (parseTime(writeTime(next)) !== null) this.ms = next;
    this.minute.set(Math.floor(this.ms / MINUTE) * MINUTE);
  }

  /** Writes the time into the town, so that it is saved. */
  commit() {
    const time = writeTime(this.now);
    if (time === this.set) return;
    this.set = time;
    this.town.tweak((d) => void (d.settings.time = time));
  }

  /** Sets the clock. */
  go(ms: number) {
    const time = writeTime(ms);
    if (parseTime(time) !== null) this.town.tweak((d) => void (d.settings.time = time));
    this.tick(0);
  }
}

/** The clock of the open town. */
export const clock = new TownClock(town);
