import {
  add,
  area,
  dist,
  inMulti,
  norm,
  project,
  simplify,
  strokePolygons,
  sub,
  subtract,
  union,
  type MultiPoly,
} from "../geometry/poly";
import type { V2 } from "./types";

/** Smaller islands and puddles are leftovers of the drawing, in m². */
const SPECK = 4;

/** Adds an area to the land, or turns it into water. */
export const drawLand = (land: MultiPoly, shape: MultiPoly, make: "land" | "water"): MultiPoly =>
  (make === "land" ? union([...land, ...shape]) : subtract(land, shape))
    .filter((poly) => Math.abs(area(poly[0])) > SPECK)
    .map(([outline, ...holes]) => [outline, ...holes.filter((h) => Math.abs(area(h)) > SPECK)]);

/** What a round brush covers on its way along a freehand path. */
export const brushArea = (path: V2[], width: number): MultiPoly =>
  strokePolygons(simplify(path, Math.max(0.5, width / 50)), width, true, 24);

/** The point itself, or the closest place on land a few meters in from the shore. */
export const dryPoint = (land: MultiPoly | null, p: V2): V2 => {
  if (!land?.length || inMulti(p, land)) return p;
  const shore = land
    .flatMap((poly) => poly.flatMap((r) => r.map((a, i) => project(p, a, r[(i + 1) % r.length]))))
    .reduce((a, b) => (b.d < a.d ? b : a)).q;
  if (dist(p, shore) < 0.01) return p;
  const inland = add(shore, norm(sub(shore, p)), 4);
  return inMulti(inland, land) ? inland : shore;
};
