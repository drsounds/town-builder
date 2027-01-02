import { useEffect, useRef } from "react";
import { TapButton } from "./Joystick";

/** The buttons in an elevator: one for every floor. */
export const LiftPanel = ({
  lift: { first, floors, at, pick },
  touch,
  onGo,
}: {
  lift: { first: number; floors: number; at: number; pick: number };
  touch: boolean;
  onGo: (stop: number) => void;
}) => {
  const chosen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chosen.current
      ?.querySelector(`[data-stop="${pick}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pick]);
  return (
    <section
      aria-label="Elevator"
      className="ui-surface-strong ui-ink pointer-events-auto flex max-w-[15.5rem] flex-col gap-2 rounded-2xl border p-3 shadow-lg backdrop-blur-md"
    >
      <h2 className="text-[16px] leading-none">
        Elevator, floor <span className="tabular-nums">{first + at}</span>
      </h2>
      <div
        ref={chosen}
        className="no-bar grid max-h-[min(10rem,34dvh)] grid-cols-[repeat(4,2.75rem)] gap-1.5 overflow-y-auto overscroll-contain"
      >
        {Array.from({ length: floors }, (_, stop) => stop).map((stop) => (
          <TapButton
            key={stop}
            data-stop={stop}
            aria-label={`Floor ${first + stop}`}
            aria-current={stop === at}
            onTap={() => onGo(stop)}
            className={`h-11 w-11 shrink-0 rounded-full border text-[17px] tabular-nums ${stop === at ? "ui-on" : stop === pick && !touch ? "border-[var(--ui-accent)]" : "ui-line-2"}`}
          >
            {first + stop}
          </TapButton>
        ))}
      </div>
      {!touch && (
        <p className="ui-ink-muted text-[14px] leading-snug">
          E: go to floor {first + pick}. Choose another with the wheel or a number key.
        </p>
      )}
    </section>
  );
};
