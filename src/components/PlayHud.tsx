import { ArrowLeft, CarFront, LogOut, Volume2, VolumeX } from "lucide-react";
import { useState } from "react";
import { registry } from "@/core/apps/catalog";
import type { Engine } from "@/core/engine/Engine";
import { isTouch } from "@/core/play/Input";
import { playHud } from "@/core/play/PlayMode";
import { ui, useStore, type PlayMode } from "@/core/store";
import { ClockPill } from "./ClockPill";
import { GlassPanel, HudIconButton } from "./HudControls";
import { HoldButton, Joystick, TapButton } from "./Joystick";
import { LiftPanel } from "./LiftPanel";

const KEYS = {
  walk: "WASD to walk, Shift to run, Space to jump, E to get in a car, E to send an elevator up, V for first person, drag to look",
  fps: "WASD to walk, Shift to go slowly, right mouse button or Space to jump, C to crouch, E to use elevators and cars, V for the view from behind, Esc to free the mouse",
  drive:
    "WASD to drive, Space for the handbrake, E to get out, R to recover, V for the driver's view",
  fly: "WASD to fly, Q and E down and up, Shift for speed, drag to look, F to land",
};

/** Controls while trying the town out. */
export const PlayHud = ({ engine }: { engine: Engine }) => {
  const mode = useStore(ui, (u) => u.mode) as Exclude<PlayMode, "build">;
  const hud = useStore(playHud);
  const [touch] = useState(isTouch);
  const side = useStore(ui, (u) => u.panel === "weather") ? registry.get("weather") : undefined;
  const Side = side?.Panel;
  const sound = useStore(ui, (u) => u.sound);
  const Speaker = sound ? Volume2 : VolumeX;
  const first = mode === "fps";
  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between"
      style={{
        padding:
          "calc(10px + var(--safe-t)) calc(10px + var(--safe-r)) calc(14px + var(--safe-b)) calc(10px + var(--safe-l))",
      }}
    >
      {first && (
        <div aria-hidden className="absolute inset-0 flex items-center justify-center">
          <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_0_1.5px_rgb(0_0_0/.55)]" />
        </div>
      )}
      {first && !touch && !hud.looking && (
        <div className="absolute inset-x-0 top-[36%] flex justify-center">
          <p className="ui-surface-strong ui-ink rounded-xl px-4 py-2 text-[17px]">
            Click to look around with the mouse
          </p>
        </div>
      )}
      <div className="flex items-start justify-between">
        <div className="flex flex-wrap items-start gap-2">
          <button
            type="button"
            onClick={() => ui.patch({ mode: "build" })}
            className="ui-surface-strong ui-line-2 ui-ink pointer-events-auto flex h-11 items-center gap-2 rounded-full border px-4 text-[17px] backdrop-blur-md"
          >
            <ArrowLeft className="h-5 w-5" /> Build
          </button>
          <ClockPill />
          <button
            type="button"
            aria-label="Sound"
            aria-pressed={sound}
            title={sound ? "Turn sound off (M)" : "Turn sound on (M)"}
            onClick={() => ui.patch({ sound: !sound })}
            className="ui-surface-strong ui-line-2 ui-ink pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md"
          >
            <Speaker className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>
        <div className="flex flex-col gap-2 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-0">
          {registry.byKind("mode").map(({ manifest: m, icon }) => (
            <HudIconButton
              key={m.id}
              label={m.name}
              hint={m.description}
              icon={icon}
              active={mode === m.id}
              onClick={() => ui.patch({ mode: m.id as PlayMode })}
            />
          ))}
        </div>
      </div>
      {Side && (
        <GlassPanel
          title={side!.manifest.name}
          onClose={() => ui.patch({ panel: null })}
          className="absolute top-[calc(66px+var(--safe-t))] left-[calc(10px+var(--safe-l))] z-10 max-h-[calc(100dvh-90px)] w-[min(20rem,calc(100vw-96px))]"
        >
          <Side engine={engine} />
        </GlassPanel>
      )}
      <div className="flex items-end justify-between gap-3">
        {touch ? (
          <Joystick />
        ) : (
          <p className="ui-surface-strong ui-ink max-w-md rounded-xl px-3.5 py-2 text-[15px] leading-snug">
            {KEYS[mode]}
          </p>
        )}
        <div className="flex flex-col items-end gap-3 [@media(max-height:480px)]:flex-row">
          {hud.lift && (
            <LiftPanel lift={hud.lift} touch={touch} onGo={engine.ride} onDo={engine.liftDo} />
          )}
          {(hud.canEnter || hud.driving) &&
            !hud.lift?.inside &&
            !hud.lift?.reset &&
            mode !== "fly" && (
              <TapButton
                onTap={engine.useCar}
                className="ui-on pointer-events-auto flex h-12 items-center gap-2 rounded-full border px-4 text-[17px] shadow-lg"
              >
                {hud.driving ? <LogOut className="h-5 w-5" /> : <CarFront className="h-5 w-5" />}
                {hud.driving ? "Get out" : "Get in"}
                {!touch && <kbd className="opacity-70">E</kbd>}
              </TapButton>
            )}
          <div className="flex items-end gap-3">
            {hud.driving && mode !== "fly" && (
              <div
                className="ui-surface-strong ui-ink rounded-2xl px-4 py-2 text-right leading-none"
                aria-live="off"
              >
                <span className="text-4xl tabular-nums">{hud.speed}</span>
                <span className="ui-ink-muted ml-1 text-[14px]">km/h</span>
              </div>
            )}
            {touch && mode === "drive" && <HoldButton name="brake" label="Brake" />}
            {touch && first && <HoldButton name="crouch" label="Crouch" />}
            {touch && (mode === "walk" || first) && <HoldButton name="jump" label="Jump" />}
            {touch && mode === "fly" && (
              <div className="flex gap-2">
                <HoldButton name="brake" label="Down" />
                <HoldButton name="jump" label="Up" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
