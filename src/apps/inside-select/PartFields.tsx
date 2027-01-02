import { Copy, RotateCw } from "lucide-react";
import { Button, NumberField, Row, Stepper, Swatches } from "@/components/controls";
import { FURNITURE_COLORS } from "@/apps/furniture/settings";
import { OpeningFields } from "@/apps/opening/OpeningPanel";
import { PosterFields } from "@/apps/poster/PosterPanel";
import { FinishFields } from "@/apps/room/FinishFields";
import { STAIR_COLORS } from "@/apps/stairs/settings";
import { findPart } from "@/core/doc/insideOps";
import type { Building, Item, Lift, Opening, Poster, Room, Stairs } from "@/core/doc/types";
import { storeysOf } from "@/core/geometry/buildings";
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
      case "rooms": {
        const r = part as Room;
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
                  label="Depth"
                  value={box.z1 - box.z0}
                  onChange={size(1, box.z0, box.z1 - box.z0)}
                />
              </div>
            </Row>
            <FinishFields value={r} onChange={set} />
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
        const top = storeysOf(b).length;
        return (
          <>
            <Row label="Lowest floor">
              <Stepper
                value={l.from + 1}
                min={1}
                max={l.to}
                step={1}
                onChange={(v) => set({ from: v - 1 })}
              />
            </Row>
            <Row label="Highest floor">
              <Stepper
                value={l.to + 1}
                min={l.from + 2}
                max={top}
                step={1}
                onChange={(v) => set({ to: v - 1 })}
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
      {list !== "rooms" && list !== "walls" && list !== "openings" && (
        <div className="py-2">
          <Button icon={Copy} onClick={() => duplicatePart(id)}>
            Duplicate
          </Button>
        </div>
      )}
    </>
  );
};
