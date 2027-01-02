import { ArrowDownToLine, RotateCcw, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import type { LiftAction, LiftHud } from "@/core/play/PlayMode";
import { floorName } from "@/core/geometry/buildings";
import { TapButton } from "./Joystick";

const ACTION =
  "flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-2 text-[16px] leading-tight";

/** What the elevator is up to, when it doesn't simply run. */
const report = ({ state, doomed, blocked, inside, reset, from }: LiftHud) => {
  if (state === "stuck") return "Stuck between floors.";
  if (state === "falling") return "The cable broke!";
  if (state === "mending") return "Putting the cabin back together.";
  if (state === "wreck")
    return reset
      ? "The cabin is wrecked."
      : `Out of order. The reset button is at the bottom, on floor ${floorName(from)}.`;
  if (blocked) return "Step out of the doorway, so that the doors can shut.";
  return doomed
    ? inside
      ? "Something creaks above you."
      : "Something creaks in the shaft."
    : null;
};

/** The buttons in an elevator: one for every floor, and what can go wrong. */
export const LiftPanel = ({
  lift,
  touch,
  onGo,
  onDo,
}: {
  lift: LiftHud;
  touch: boolean;
  onGo: (stop: number) => void;
  onDo: (what: LiftAction) => void;
}) => {
  const { from, floors, at, pick, state, doomed, inside, reset } = lift;
  const runs = state === "ok";
  const chosen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chosen.current
      ?.querySelector(`[data-stop="${pick}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pick]);
  const message = report(lift);
  const key = (k: string) => !touch && <kbd className="opacity-70">{k}</kbd>;
  return (
    <section
      aria-label="Elevator"
      className={`ui-surface-strong ui-ink pointer-events-auto flex ${touch ? "w-[13.75rem]" : "w-[15.75rem]"} flex-col gap-2 rounded-2xl border p-3 shadow-lg backdrop-blur-md`}
    >
      <h2 className="text-[16px] leading-none">
        Elevator, floor <span className="tabular-nums">{floorName(from + at)}</span>
      </h2>
      {message && (
        <p role="status" className="text-[15px] leading-snug">
          {message}
        </p>
      )}
      {runs && inside && (
        <div
          ref={chosen}
          className="no-bar grid max-h-[min(10rem,34dvh)] grid-cols-[repeat(4,2.75rem)] gap-1.5 overflow-y-auto overscroll-contain"
        >
          {Array.from({ length: floors }, (_, stop) => stop).map((stop) => (
            <TapButton
              key={stop}
              data-stop={stop}
              aria-label={`Floor ${floorName(from + stop)}`}
              aria-current={stop === at}
              disabled={doomed}
              onTap={() => onGo(stop)}
              className={`h-11 w-11 shrink-0 rounded-full border text-[17px] tabular-nums disabled:opacity-50 ${stop === at ? "ui-on" : stop === pick && !touch ? "border-[var(--ui-accent)]" : "ui-line-2"}`}
            >
              {floorName(from + stop)}
            </TapButton>
          ))}
        </div>
      )}
      {reset && (
        <TapButton onTap={() => onDo("reset")} className={`ui-on ${ACTION}`}>
          <RotateCcw className="h-5 w-5" />
          {state === "stuck" ? "Restart" : "Reset elevator"}
          {key("R")}
        </TapButton>
      )}
      {!doomed && (runs || state === "stuck") && (
        <div className="flex gap-1.5">
          {runs && (
            <TapButton onTap={() => onDo("jam")} className={`ui-line-2 flex-1 ${ACTION}`}>
              <TriangleAlert className="h-4.5 w-4.5" /> Jam {key("J")}
            </TapButton>
          )}
          <TapButton onTap={() => onDo("plunge")} className={`ui-line-2 flex-1 ${ACTION}`}>
            <ArrowDownToLine className="h-4.5 w-4.5" /> Crash {key("P")}
          </TapButton>
        </div>
      )}
      {!touch && runs && inside && !doomed && (
        <p className="ui-ink-muted text-[14px] leading-snug">
          E goes to floor {floorName(from + pick)}. The wheel or a number key chooses another.
        </p>
      )}
    </section>
  );
};
