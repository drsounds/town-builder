import { LIFT_CAB } from "./interior";
import { MeshBuilder, type P3 } from "./MeshBuilder";
import { Kit, rgb } from "./objects";
import type { V2 } from "../doc/types";

// What an elevator's cabin breaks into. Every piece lies flat around its own
// middle, and knows where it sits in the whole cabin.

export type Shard = {
  mesh: MeshBuilder;
  /** The middle of the piece in the cabin. */
  home: P3;
  /** How it is turned there: its x axis and its normal. */
  along: P3;
  normal: P3;
  /** The foot of a wall, which stays up, torn and bent. */
  stands: boolean;
};

/** The same wreck every time for the same seed. */
export const chance = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const THICK = 0.035;

const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** A flat piece with straight edges, lying down, from corners in order. */
const plate = (corners: V2[], hex: string, key: string) => {
  const m = new MeshBuilder();
  const [face, edge] = [rgb(hex), rgb(key === "glass" ? hex : "#8d9296")];
  const o: V2 = [0, 0];
  const h = THICK / 2;
  corners.forEach(([x, z], i) => {
    const [u, w] = corners[(i + 1) % corners.length];
    const out: P3 = [x + u, 0, z + w];
    m.facing(key, out, [x, -h, z], [u, -h, w], [u, h, w], o, o, o, edge);
    m.facing(key, out, [x, -h, z], [u, h, w], [x, h, z], o, o, o, edge);
    if (i < 1 || i > corners.length - 2) return;
    const [a, b, c] = [corners[0], corners[i], corners[i + 1]];
    for (const y of [-h, h])
      m.facing(key, [0, y, 0], [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], o, o, o, face);
  });
  return m;
};

/** The cabin of `cabMesh` and its two doors, in pieces. */
export const cabShards = (color: string): Shard[] => {
  const rnd = chance(77);
  const out: Shard[] = [];
  const s = LIFT_CAB;
  /** Tears a panel of w by h, whose middle is `mid`, along `along` and up `up`. */
  const tear = (
    hex: string,
    mid: P3,
    along: P3,
    up: P3,
    [w, h]: V2,
    [cols, rows]: V2,
    wall = false,
    key = "kit",
  ) => {
    const normal = cross(up, along);
    const nodes = Array.from({ length: cols + 1 }, (_, i) =>
      Array.from({ length: rows + 1 }, (_, j): V2 => {
        // The outline stays straight, tears inside it don't.
        const du = i && i < cols ? (rnd() - 0.5) * 0.6 : 0;
        const dv = j && j < rows ? (rnd() - 0.5) * 0.6 : 0;
        return [((i + du) / cols - 0.5) * w, ((j + dv) / rows - 0.5) * h];
      }),
    );
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const q = [nodes[i][j], nodes[i + 1][j], nodes[i + 1][j + 1], nodes[i][j + 1]];
        const split = rnd() < 0.5;
        for (const ring of split ? [q.slice(0, 3), [q[0], q[2], q[3]]] : [q]) {
          const u = ring.reduce((t, p) => t + p[0], 0) / ring.length;
          const v = ring.reduce((t, p) => t + p[1], 0) / ring.length;
          out.push({
            // z runs against `up`, so that x, normal and z are right-handed.
            mesh: plate(
              ring.map((p): V2 => [p[0] - u, -(p[1] - v)]),
              hex,
              key,
            ),
            home: [0, 1, 2].map((k) => mid[k] + along[k] * u + up[k] * v) as P3,
            along,
            normal: normal.map((k) => -k) as P3,
            stands: wall && j === 0,
          });
        }
      }
  };
  const up: P3 = [0, 1, 0];
  tear(color, [-s / 2 + 0.02, 1.12, 0], [0, 0, 1], up, [s, 2.25], [2, 3], true);
  for (const z of [-1, 1])
    tear(color, [0, 1.12, z * (s / 2 - 0.02)], [1, 0, 0], up, [s, 2.25], [2, 3], true);
  tear("#dfe3e4", [0, 2.28, 0], [1, 0, 0], [0, 0, -1], [s, s], [2, 2]);
  tear("#4a4f54", [0, -0.03, 0], [1, 0, 0], [0, 0, -1], [s, s], [2, 2]);
  // The doors: panes, which break smaller than steel.
  const front = LIFT_CAB / 2;
  for (const z of [-1, 1])
    tear("#cfe6ee", [front, 1.1, z * 0.26], [0, 0, 1], up, [0.42, 1.9], [2, 5], false, "glass");

  // What was fixed to them: the lamp, the rails, the buttons, and the cable.
  const loose = (
    home: P3,
    make: (k: Kit) => void,
    along: P3 = [1, 0, 0],
    normal: P3 = [0, 1, 0],
  ) => {
    const k = new Kit();
    make(k);
    out.push({ mesh: k.m, home, along, normal, stands: false });
  };
  for (const z of [-0.5, -0.03, 0.03, 0.5])
    loose(
      [front, 1.06, z],
      (k) => k.beam("#b4babd", [-1.04, 0, 0], [1.04, 0, 0], 0.05),
      [0, 1, 0],
      [1, 0, 0],
    );
  for (const x of [-0.2, 0.2])
    loose([x, 2.22, 0], (k) => k.box("#fff6d8", 0, -0.015, 0, 0.38, 0.03, 0.8));
  for (const z of [-1, 1])
    for (const x of [-0.4, 0.4])
      loose([x, 0.93, z * (s / 2 - 0.08)], (k) =>
        k.beam("#c9ced1", [-0.37, 0, 0], [0.37, 0, 0.06], 0.045),
      );
  loose([s / 2 - 0.3, 1.2, -s / 2 + 0.06], (k) => {
    k.box("#23272b", 0, -0.02, 0, 0.4, 0.04, 0.2);
    for (let i = 0; i < 4; i++) k.box("#ffd23f", -0.12 + i * 0.08, 0.02, 0, 0.04, 0.02, 0.05);
  });
  loose([0, 2.36, 0], (k) => {
    // A loop and a half of cable, with a frayed end.
    const p = (i: number): P3 => {
      const [a, r] = [i * 0.62, 0.34 - i * 0.008];
      return [Math.cos(a) * r, 0.02 + i * 0.006, Math.sin(a) * r];
    };
    for (let i = 0; i < 15; i++) k.beam("#2b2e31", p(i), p(i + 1), 0.035);
    const [x, y, z] = p(15);
    for (const d of [-0.08, 0, 0.08])
      k.beam("#7d8388", [x, y, z], [x - 0.16, y + 0.05, z + d], 0.012);
  });
  return out;
};
