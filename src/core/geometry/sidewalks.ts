import type { TownDoc, V2 } from "../doc/types";
import { buildNetwork, type Loop } from "./network";
import { cross, dist, dot, norm, perp, sub } from "./poly";

/** What keeps a front wall from sharing a plane with the block's retaining wall. */
export const STREET_GAP = 0.05;

/**
 * A straight stretch of the border between streets and land: the back of the
 * sidewalk, where front walls stand. The land is to the left of `dir`.
 */
export type SidewalkLine = {
  a: V2;
  b: V2;
  dir: V2;
  /** Away from the street. */
  into: V2;
  length: number;
  /** Whether another street closes the land off at that end. */
  closed: [start: boolean, end: boolean];
  /** The whole border this is a part of. */
  ring: V2[];
};

/** The straight stretches around each loop, across the far side of T-crossings too. */
export const sidewalkLines = (loops: Loop[]): SidewalkLine[] =>
  loops.flatMap(({ points, ring }) => {
    const n = points.length;
    const dirs = points.map((q, i) => norm(sub(points[(i + 1) % n].p, q.p)));
    const turns = (i: number, j: number) => cross(dirs[i % n], dirs[j % n]);
    const straight = (i: number, j: number) =>
      Math.abs(turns(i, j)) < 0.01 && dot(dirs[i % n], dirs[j % n]) > 0;
    const first = dirs.findIndex((_, i) => !straight(i + n - 1, i));
    if (first < 0) return [];
    const out: SidewalkLine[] = [];
    for (let i = first; i < first + n;) {
      let j = i;
      let along = !!points[i % n].along;
      while (j + 1 < first + n && straight(j, j + 1)) along = !!points[++j % n].along || along;
      const [a, b] = [points[i % n].p, points[(j + 1) % n].p];
      if (along) {
        const dir = norm(sub(b, a));
        const closed: [boolean, boolean] = [turns(i + n - 1, i) > 0.3, turns(j, j + 1) > 0.3];
        out.push({ a, b, dir, into: perp(dir), length: dist(a, b), closed, ring });
      }
      i = j + 1;
    }
    return out;
  });

let last: { nodes: object; edges: object; lines: SidewalkLine[] } | null = null;
/** All of a town's stretches. Kept until a street changes. */
export const townSidewalks = (doc: TownDoc): SidewalkLine[] => {
  if (last?.nodes !== doc.nodes || last.edges !== doc.edges)
    last = { nodes: doc.nodes, edges: doc.edges, lines: sidewalkLines(buildNetwork(doc).loops) };
  return last.lines;
};
