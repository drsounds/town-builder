import { addPart, editInside, findPart, movePart } from "@/core/doc/insideOps";
import { sharesStairs, starterInterior } from "@/core/doc/layouts";
import type { Building, Interior, PartOf, TownDoc, V2 } from "@/core/doc/types";
import { project } from "@/core/geometry/poly";
import { goInside, toast, town, ui } from "@/core/store";

/** Changes the inside of the building that is open. */
export const editOpen = (change: (i: Interior) => void) => {
  const { inside } = ui.get();
  if (inside) town.edit((d) => editInside(d, inside.id, change));
};

const open = () =>
  town
    .get()
    .objects.find((o): o is Building => o.id === ui.get().inside?.id && o.type === "building");

export const duplicatePart = (id: string) => {
  const found = findPart(open(), id);
  if (!found) return;
  let copy = "";
  editOpen((i) => {
    const { id: _, ...rest } = structuredClone(found.part);
    void _;
    movePart(found.list, rest as PartOf[typeof found.list], 0.5, 0.5);
    copy = addPart(i, found.list, rest as never);
  });
  ui.patch({ selection: { kind: "inside", id: copy } });
};

/** A quarter turn for stairs and elevators, half a turn in a wall, an eighth for the rest. */
export const turnPart = (id: string) =>
  editOpen((i) => {
    const turn = (p: { ry: number } | undefined, by: number) => {
      if (p) p.ry = (p.ry + by) % (Math.PI * 2);
    };
    const by = (list: { id: string; ry: number }[]) => list.find((p) => p.id === id);
    turn(by(i.openings), Math.PI);
    turn(by(i.stairs), Math.PI / 2);
    turn(by(i.lifts), Math.PI / 2);
    turn(by(i.items), Math.PI / 4);
  });

/** The way from a building to its nearest street, in the building's own space. */
const toStreet = (doc: TownDoc, b: Building): V2 => {
  let best: V2 = [0, 1];
  let d = Infinity;
  for (const e of Object.values(doc.edges)) {
    const [m, n] = [doc.nodes[e.a], doc.nodes[e.b]];
    const hit = project([b.x, b.z], [m.x, m.z], [n.x, n.z]);
    if (hit.d >= d || hit.d < 0.1) continue;
    d = hit.d;
    best = [(hit.q[0] - b.x) / hit.d, (hit.q[1] - b.z) / hit.d];
  }
  const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
  return [best[0] * c - best[1] * s, best[0] * s + best[1] * c];
};

/** Nothing has been modelled inside yet. */
export const isBare = (b: Building) =>
  !b.interior || Object.values(b.interior).every((l) => !Object.keys(l).length);

/** Gives a building the furnished layout to start from. */
export const furnish = (b: Building) =>
  town.edit((d) => {
    const k = d.objects.find((o) => o.id === b.id);
    if (k?.type === "building") k.interior = starterInterior(b, toStreet(town.get(), b));
  });

/**
 * Goes inside. Apartment and office buildings that were never opened get their
 * shared stairwells first, with an apartment or office on either side.
 */
export const openBuilding = (b: Building) => {
  if (!b.interior && sharesStairs(b)) {
    furnish(b);
    toast("Shared stairwells lead to every floor. Undo for an empty building.");
  }
  goInside(b.id);
};
