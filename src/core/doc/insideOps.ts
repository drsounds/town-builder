import { emptyInterior, innerRing, isOuter, OPENINGS } from "../geometry/interior";
import { floorsOf, type Storey } from "../geometry/buildings";
import { intersect, type Ring } from "../geometry/poly";
import {
  newId,
  PART_LISTS,
  type Building,
  type Interior,
  type OpeningKind,
  type PartList,
  type PartOf,
  type TownDoc,
  type V2,
} from "./types";

/** Changes the inside of a building, and gives it one if it has none. */
export const editInside = (doc: TownDoc, id: string, change: (i: Interior) => void) => {
  const b = doc.objects.find((o) => o.id === id);
  if (b?.type !== "building") return;
  b.interior ??= emptyInterior();
  change(b.interior);
};

export const addPart = <K extends PartList>(i: Interior, list: K, part: Omit<PartOf[K], "id">) => {
  const id = newId("i");
  (i[list] as { id: string }[]).push({ ...part, id });
  return id;
};

/** A part and the list it is in. */
export const findPart = (b: Building | undefined, id: string) => {
  for (const list of PART_LISTS) {
    const part = b?.interior?.[list].find((p) => p.id === id);
    if (part) return { list, part };
  }
  return null;
};

export const movePart = (list: PartList, p: PartOf[PartList], dx: number, dz: number) => {
  if ("points" in p) {
    for (const q of (p as { points: V2[] }).points) {
      q[0] += dx;
      q[1] += dz;
    }
  } else {
    (p as { x: number }).x += dx;
    (p as { z: number }).z += dz;
  }
};

/** What is drawn of a room: the part inside the outer walls. */
export const fitRoom = (s: Storey, ring: Ring): Ring | null =>
  intersect([[ring]], [[innerRing(s)]])[0]?.[0] ?? null;

/** Puts a copy of a floor on another one. Stairs and elevators stay as they are. */
export const copyLevel = (b: Building, from: number, to: number) => {
  const i = b.interior;
  if (!i || from === to) return;
  const s = floorsOf(b)[from];
  for (const list of ["rooms", "walls", "openings", "items", "posters"] as const) {
    const parts = i[list] as { id: string; level: number }[];
    const copies = parts
      .filter((p) => p.level === from)
      .map((p) => {
        // Plain copies: the originals may be drafts.
        const copy = { ...JSON.parse(JSON.stringify(p)), id: newId("i"), level: to };
        // Street doors would open into the air, so they become windows.
        if (
          list === "openings" &&
          to > 0 &&
          s &&
          isOuter(s, copy) &&
          !OPENINGS[copy.kind as OpeningKind].sill
        )
          copy.kind = copy.width > 2 ? "wide" : "window";
        return copy as { id: string; level: number };
      });
    (i[list] as { id: string; level: number }[]) = [
      ...parts.filter((p) => p.level !== to),
      ...copies,
    ];
  }
  if (i.base[from]) i.base[to] = { ...i.base[from] };
};
