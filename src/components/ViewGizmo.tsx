import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Side } from "@/core/engine/CameraRig";
import type { Engine } from "@/core/engine/Engine";

const SIZE = 76;
const ARM = 26;

const AXES: { side: Side; to: [number, number, number]; color: string; name: string }[] = [
  { side: "x", to: [1, 0, 0], color: "#ff6b6b", name: "Look from X" },
  { side: "-x", to: [-1, 0, 0], color: "#ff6b6b", name: "Look from the other side of X" },
  { side: "y", to: [0, 1, 0], color: "#8fd14f", name: "Look from above" },
  { side: "z", to: [0, 0, 1], color: "#5aa9ff", name: "Look from Z" },
  { side: "-z", to: [0, 0, -1], color: "#5aa9ff", name: "Look from the other side of Z" },
];

/** The map's axes as the camera sees them: drag to turn the view, press an axis to look along it. */
export const ViewGizmo = ({ engine }: { engine: Engine }) => {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  /** Where each ball is from the middle, in pixels, and how near it is to the viewer. */
  const balls = useRef(AXES.map(() => new THREE.Vector3()));

  useEffect(() => {
    const el = root.current!;
    const buttons = [...el.querySelectorAll<HTMLElement>("button")];
    const lines = [...el.querySelectorAll("line")];
    const turn = new THREE.Quaternion();
    const shown = new THREE.Quaternion(0, 0, 0, 0);
    let timer = 0;
    const draw = () => {
      timer = requestAnimationFrame(draw);
      const q = engine.camera.quaternion;
      if (shown.equals(q)) return;
      shown.copy(q);
      turn.copy(q).invert();
      AXES.forEach(({ to }, i) => {
        const p = balls.current[i].set(...to).applyQuaternion(turn);
        const [x, y] = [p.x * ARM, -p.y * ARM];
        const near = 0.5 + p.z / 2;
        const b = buttons[i].style;
        b.transform = `translate(${x}px, ${y}px) scale(${0.85 + near * 0.2})`;
        b.zIndex = String(Math.round(near * 10) + 1);
        b.opacity = String(0.65 + near * 0.35);
        lines[i].setAttribute("x2", String(x));
        lines[i].setAttribute("y2", String(y));
      });
    };
    draw();
    return () => cancelAnimationFrame(timer);
  }, [engine]);

  /** The ball under a press, the one in front if several are. */
  const pressed = (e: React.PointerEvent): Side => {
    const r = root.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
    let best: Side = "angle";
    let score = -Infinity;
    balls.current.forEach((p, i) => {
      const far = Math.hypot(p.x * ARM - x, -p.y * ARM - y);
      const now = p.z * 8 - far;
      if (far < 14 && now > score) [best, score] = [AXES[i].side, now];
    });
    return best;
  };

  return (
    <div
      ref={root}
      role="group"
      aria-label="View direction"
      title="Drag to turn the view. Press an axis to look along it."
      className="ui-surface-strong ui-line-2 pointer-events-auto relative shrink-0 cursor-grab touch-none rounded-full border backdrop-blur-md select-none active:cursor-grabbing"
      style={{ width: SIZE, height: SIZE }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (drag.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
        if (!d.moved && Math.hypot(dx, dy) < (e.pointerType === "mouse" ? 3 : 8)) return;
        Object.assign(d, { x: e.clientX, y: e.clientY, moved: true });
        engine.rig.orbit(dx * 2, dy * 2);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        drag.current = null;
        if (!d.moved) engine.rig.lookFrom(pressed(e));
      }}
      onPointerCancel={() => (drag.current = null)}
    >
      <svg
        aria-hidden
        className="absolute inset-0 h-full w-full"
        viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
      >
        {AXES.map(({ side, color }) => (
          <line
            key={side}
            stroke={color}
            strokeWidth={side.startsWith("-") ? 0 : 2.5}
            strokeLinecap="round"
          />
        ))}
      </svg>
      {AXES.map(({ side, color, name }) => (
        // The circle handles pointers itself. These are for the keyboard and screen readers.
        <button
          key={side}
          type="button"
          aria-label={name}
          className="pointer-events-none absolute top-1/2 left-1/2 -mt-[9px] -ml-[9px] flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 text-[12px] leading-none font-bold text-[#12202a]"
          style={{
            borderColor: color,
            background: side.startsWith("-") ? "rgb(18 30 34 / 0.9)" : color,
          }}
          onClick={() => engine.rig.lookFrom(side)}
        >
          {side.startsWith("-") ? "" : side.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
