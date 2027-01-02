import { Copy, RotateCw } from "lucide-react";
import { Button, NumberField, Row, Stepper, Swatches } from "@/components/controls";
import { FURNITURE_COLORS } from "@/apps/furniture/settings";
import { OpeningFields } from "@/apps/opening/OpeningPanel";
import { PosterFields } from "@/apps/poster/PosterPanel";
import { FinishFields } from "@/apps/room/FinishFields";
import { STAIR_COLORS } from "@/apps/stairs/settings";
import { findPart } from "@/core/doc/insideOps";
import { POOL_COLORS } from "@/apps/pool/settings";
import type {
  Building,
  Hall,
  Item,
  Lift,
  Opening,
  Pool,
  Poster,
  Room,
  Stairs,
} from "@/core/doc/types";
import { floorName, levelsOf } from "@/core/geometry/buildings";
import { deepest, poolLevels, SHALLOWEST } from "@/core/geometry/interior";
import { FURNITURE } from "@/core/geometry/furniture";
import { boxOf } from "@/core/geometry/poly";
import { duplicatePart, editOpen, turnPart } from "./actions";

export const partTitle = (b: Building, id: string) => {
  const found = findPart(b, id);
  switch (found?.list) {
    case "rooms":
      return "Room";
    case "walls":
      return "Wall";
    case "pools":
      return "Swimming pool";
    case "halls":
      return "High hall";
    case "openings":
      return "Door or window";
    case "stairs":
      return "Stairs";
    case "lifts":
      return "Elevator";
    case "items":
      return FURNITURE[(found.part as Item).kind]?.label ?? "Furniture";
    default:
      return "Sign";
  }
};

const depthOf = (b: Building, p: Pool) => {
  const { top, bed } = poolLevels(b, p);
  return Math.round((top - bed) * 10) / 10;
};

/** Edits one part of a building's inside. */
export const PartFields = ({ b, id }: { b: Building; id: string }) => {
  const found = findPart(b, id);
  if (!found) return null;
  const { list, part } = found;
  const set = (change: object) =>
    editOpen((i) => void Object.assign(i[list].find((p) => p.id === id) ?? {}, change));
  const color = (value: string, colors: string[]) => (
    <Row label="Colour">
      <Swatches value={value} colors={colors} label="Colour" onChange={(c) => set({ color: c })} />
    </Row>
  );
  const turn = (text = "Turn") => (
    <Button icon={RotateCw} onClick={() => turnPart(id)}>
      {text}
    </Button>
  );
  const height = (y: number, step = 0.1) => (
    <Row label="Height">
      <Stepper value={y} min={-5} max={10} step={step} unit=" m" onChange={(v) => set({ y: v })} />
    </Row>
  );
  const fields = () => {
    switch (list) {
      case "rooms":
      case "pools":
      case "halls": {
        const r = part as Room | Pool | Hall;
        const box = boxOf(r.points);
        // Stretches the room away from its first corner.
        const size = (axis: 0 | 1, from: number, old: number) => (v: number) => {
          const k = Math.max(0.8, v) / old;
          set({
            points: r.points.map((p) =>
              axis ? [p[0], from + (p[1] - from) * k] : [from + (p[0] - from) * k, p[1]],
            ),
          });
        };
        return (
          <>
            <Row label="Size" stack>
              <div className="flex gap-1.5">
                <NumberField
                  label="Width"
                  value={box.x1 - box.x0}
                  onChange={size(0, box.x0, box.x1 - box.x0)}
                />
                <NumberField
                  label={list === "pools" ? "Length" : "Depth"}
                  value={box.z1 - box.z0}
                  onChange={size(1, box.z0, box.z1 - box.z0)}
                />
              </div>
            </Row>
            {list === "rooms" && <FinishFields value={r as Room} onChange={set} />}
            {list === "pools" && (
              <>
                <Row label="Water depth">
                  <Stepper
                    value={depthOf(b, r as Pool)}
                    min={SHALLOWEST}
                    max={Math.floor(deepest(b, r.level) * 10) / 10}
                    step={0.2}
                    unit=" m"
                    onChange={(depth) => set({ depth })}
                  />
                </Row>
                {color((r as Pool).color, POOL_COLORS)}
              </>
            )}
            {list === "halls" && (
              <Row label="Floors up">
                <Stepper
                  value={(r as Hall).floors}
                  min={1}
                  max={Math.max(1, levelsOf(b).filter((l) => l > r.level).length)}
                  step={1}
                  onChange={(floors) => set({ floors })}
                />
              </Row>
            )}
          </>
        );
      }
      case "openings":
        return (
          <>
            <OpeningFields value={part as Opening} onChange={set} />
            <div className="py-2">{turn("Open the other way")}</div>
          </>
        );
      case "stairs":
        return (
          <>
            {color((part as Stairs).color, STAIR_COLORS)}
            <div className="py-2">{turn()}</div>
          </>
        );
      case "lifts": {
        const l = part as Lift;
        const levels = levelsOf(b);
        const top = levels[levels.length - 1];
        return (
          <>
            <Row label="Lowest floor">
              <Stepper
                value={l.from}
                min={levels[0]}
                max={l.to - 1}
                format={floorName}
                step={1}
                onChange={(from) => set({ from })}
              />
            </Row>
            <Row label="Highest floor">
              <Stepper
                value={l.to}
                min={l.from + 1}
                format={floorName}
                max={top}
                step={1}
                onChange={(to) => set({ to })}
              />
            </Row>
            {color(l.color, STAIR_COLORS)}
            <div className="py-2">{turn()}</div>
          </>
        );
      }
      case "items": {
        const o = part as Item;
        return (
          <>
            {color(o.color, FURNITURE_COLORS)}
            {height(o.y)}
            <div className="py-2">{turn()}</div>
          </>
        );
      }
      case "posters":
        return (
          <>
            {height((part as Poster).y)}
            <PosterFields value={part as Poster} onChange={set} />
          </>
        );
      default:
        return null;
    }
  };
  return (
    <>
      {fields()}
      {!["rooms", "walls", "openings", "pools", "halls"].includes(list) && (
        <div className="py-2">
          <Button icon={Copy} onClick={() => duplicatePart(id)}>
            Duplicate
          </Button>
        </div>
      )}
    </>
  );
};
