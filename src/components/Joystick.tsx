import { useRef, useState } from "react";
import { touchPad } from "@/core/play/Input";

const R = 52;

/** Thumb stick for walking, driving and flying. */
export const Joystick = () => {
  const base = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<[number, number] | null>(null);
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2);
    let y = e.clientY - (r.top + r.height / 2);
    const l = Math.hypot(x, y);
    if (l > R) {
      x *= R / l;
      y *= R / l;
    }
    setAt([x, y]);
    const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
    touchPad.patch({ x: dead(x / R), y: dead(-y / R) });
  };
  const end = () => {
    setAt(null);
    touchPad.patch({ x: 0, y: 0 });
  };
  return (
    <div
      ref={base}
      role="presentation"
      className="ui-surface ui-line-2 pointer-events-auto relative h-32 w-32 touch-none rounded-full border backdrop-blur-sm"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => at && move(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div
        className="absolute top-1/2 left-1/2 h-14 w-14 rounded-full bg-white/80 shadow-lg"
        style={{
          transform: `translate(calc(-50% + ${at?.[0] ?? 0}px), calc(-50% + ${at?.[1] ?? 0}px))`,
        }}
      />
    </div>
  );
};

/**
 * A button for while you walk or drive. Browsers give no click to a second
 * finger while the first one holds the stick, so it reacts to the press.
 */
export const TapButton = ({
  onTap,
  ...rest
}: { onTap: () => void } & Omit<React.ComponentProps<"button">, "onClick" | "onPointerDown">) => (
  <button
    type="button"
    onPointerDown={(e) => e.button === 0 && onTap()}
    // From the keyboard.
    onClick={(e) => e.detail === 0 && onTap()}
    {...rest}
  />
);

export const HoldButton = ({
  label,
  name,
}: {
  label: string;
  name: "jump" | "brake" | "crouch";
}) => {
  const set = (v: boolean) => touchPad.patch({ [name]: v });
  return (
    <button
      type="button"
      className="ui-surface-strong ui-line-2 ui-ink pointer-events-auto h-16 w-16 touch-none rounded-full border text-[14px] backdrop-blur-sm"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
    >
      {label}
    </button>
  );
};
