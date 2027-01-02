import { Kit } from "./objects";
import type { MeshBuilder } from "./MeshBuilder";

// Furniture from a few boxes and cones, like the scenery. Local space, feet at
// y = 0, its front towards +x and its back at x = -depth / 2.

export const FURNITURE_GROUPS = [
  "Living",
  "Kitchen",
  "Bedroom",
  "Bathroom",
  "Work and shop",
  "Decoration",
  "Swimming pool",
] as const;

export type FurnitureDef = {
  label: string;
  group: (typeof FURNITURE_GROUPS)[number];
  /** Depth and width in meters. */
  size: [number, number];
  color: string;
  /** Stands with its back to a wall when there is one near. */
  wall?: boolean;
  /** Gives light from this height; its shade shines by itself. */
  light?: number;
  /** Hangs from the ceiling. */
  hangs?: boolean;
  /** Stands at the edge of a pool, which is at x = 0, and faces the water. */
  poolside?: boolean;
  /** Height of its highest platform. */
  stand?: number;
  /** Ladders up its back, each `side` of the middle. */
  ladders?: { x: number; side: number; low: number; high: number }[];
  make: (k: Kit, color: string) => unknown;
};

/** Lamp shades have a material that needs no light. */
const shade = (k: Kit, draw: (s: Kit) => unknown) => {
  const s = new Kit();
  draw(s);
  const part = s.m.parts.get("kit")!;
  const to = k.m.parts.get("shade");
  if (to) for (const f of ["positions", "uvs", "colors"] as const) to[f].push(...part[f]);
  else k.m.parts.set("shade", part);
};

const WOOD = "#9a6a3c";
const DARK = "#2b2f33";
const WHITE = "#f2f0ea";
const METAL = "#b4babd";

const legs = (k: Kit, hex: string, d: number, w: number, h: number, t = 0.06) => {
  for (const x of [-1, 1])
    for (const z of [-1, 1]) k.box(hex, (x * (d - t)) / 2, 0, (z * (w - t)) / 2, t, h, t);
  return k;
};
/** The rungs and rails of a ladder at x. */
const rungs = (k: Kit, x: number, z: number, low: number, high: number) => {
  for (const s of [-0.24, 0.24]) k.beam(METAL, [x, low, z + s], [x, high + 0.9, z + s], 0.05);
  for (let y = low + 0.25; y < high - 0.05; y += 0.28)
    k.beam(METAL, [x, y, z - 0.24], [x, y, z + 0.24], 0.04);
};
/**
 * A platform whose top is at `y`, from x0 to x1 with the pool's edge at 0. Its
 * legs stand on the floor, or on the back half only. Railings at the sides.
 */
const platform = (k: Kit, c: string, x0: number, x1: number, y: number, w: number, leg = -0.15) => {
  k.box(c, (x0 + x1) / 2, y - 0.16, 0, x1 - x0, 0.16, w);
  for (const x of [x0 + 0.1, leg])
    for (const s of [-1, 1]) k.box(METAL, x, 0, s * (w / 2 - 0.08), 0.14, y - 0.16, 0.14);
  const end = Math.max(x0 + 1, Math.min(x1 - 0.5, 0.9));
  for (const s of [-1, 1]) {
    const z = s * (w / 2 - 0.04);
    for (const h of [0.3, 0.6, 1]) k.beam(METAL, [x0, y + h, z], [end, y + h, z], 0.05);
    for (const x of [x0 + 0.03, (x0 + end) / 2, end]) k.beam(METAL, [x, y, z], [x, y + 1, z], 0.05);
  }
};
const chair = (k: Kit, c: string, x = 0, z = 0) => {
  for (const i of [-1, 1])
    for (const j of [-1, 1]) k.box(WOOD, x + i * 0.18, 0, z + j * 0.18, 0.05, 0.44, 0.05);
  return k.box(c, x, 0.42, z, 0.44, 0.06, 0.44).box(c, x - 0.2, 0.48, z, 0.05, 0.46, 0.44);
};
const sofa = (k: Kit, c: string, w: number) => {
  k.box(c, 0, 0.08, 0, 0.9, 0.34, w).box(c, -0.34, 0.42, 0, 0.22, 0.42, w);
  for (const s of [-1, 1]) k.box(c, 0, 0.42, s * (w / 2 - 0.1), 0.9, 0.18, 0.2);
  const n = Math.max(1, Math.round((w - 0.4) / 0.75));
  for (let i = 0; i < n; i++)
    k.box(
      "#f4efe4",
      0.1,
      0.42,
      ((i + 0.5) / n - 0.5) * (w - 0.44),
      0.6,
      0.1,
      (w - 0.44) / n - 0.04,
    );
  return k;
};
const bed = (k: Kit, c: string, w: number) => {
  k.box(WOOD, 0, 0.12, 0, 2.1, 0.2, w).box(WOOD, -1.03, 0, 0, 0.08, 1, w);
  k.box(WHITE, 0.02, 0.32, 0, 2, 0.18, w - 0.08).box(c, 0.32, 0.36, 0, 1.44, 0.18, w - 0.02);
  const n = w > 1.3 ? 2 : 1;
  for (let i = 0; i < n; i++)
    k.box(
      "#ffffff",
      -0.72,
      0.5,
      ((i + 0.5) / n - 0.5) * (w - 0.15),
      0.4,
      0.1,
      (w - 0.3) / n - 0.08,
    );
  return k;
};
const counter = (k: Kit, c: string, w: number) =>
  k
    .box(c, -0.01, 0.08, 0, 0.58, 0.8, w)
    .box(DARK, -0.04, 0, 0, 0.5, 0.08, w)
    .box("#d8d4cb", 0, 0.88, 0, 0.62, 0.04, w);
const books = (k: Kit, x: number, y: number, w: number, seed: number) => {
  const c = ["#a8433a", "#3c6a8f", "#d9b44a", "#4d7d56", "#e6dfd0", "#6a4c7d"];
  const n = Math.floor(w / 0.09);
  for (let i = 0; i < n; i++)
    if ((i * 7 + seed) % 6)
      k.box(
        c[(i * 5 + seed) % 6],
        x,
        y,
        -w / 2 + (i + 0.5) * 0.09,
        0.2,
        0.2 + ((i * 3 + seed) % 4) * 0.025,
        0.07,
      );
};
const shelf = (k: Kit, c: string, w: number, h: number, rows: number) => {
  k.box(c, -0.15, 0, 0, 0.03, h, w);
  for (const s of [-1, 1]) k.box(c, 0, 0, s * (w / 2 - 0.02), 0.33, h, 0.04);
  for (let i = 0; i <= rows; i++) k.box(c, 0, (i * (h - 0.04)) / rows, 0, 0.33, 0.04, w);
  return k;
};
const screen = (k: Kit, x: number, y: number, w: number, h: number) =>
  k.box(DARK, x, y, 0, 0.05, h, w).box("#5f8fb5", x + 0.028, y + 0.03, 0, 0.01, h - 0.06, w - 0.06);

export const FURNITURE: Record<string, FurnitureDef> = {
  sofa: {
    label: "Sofa",
    group: "Living",
    size: [0.9, 2.1],
    color: "#4f7d86",
    wall: true,
    make: (k, c) => sofa(k, c, 2.1),
  },
  armchair: {
    label: "Armchair",
    group: "Living",
    size: [0.9, 0.95],
    color: "#c98a3c",
    make: (k, c) => sofa(k, c, 0.95),
  },
  coffeetable: {
    label: "Coffee table",
    group: "Living",
    size: [0.6, 1.1],
    color: WOOD,
    make: (k, c) => legs(k, c, 0.6, 1.1, 0.38).box(c, 0, 0.38, 0, 0.6, 0.05, 1.1),
  },
  tv: {
    label: "TV",
    group: "Living",
    size: [0.42, 1.6],
    color: WOOD,
    wall: true,
    make: (k, c) =>
      screen(k.box(c, 0, 0.08, 0, 0.42, 0.42, 1.6), 0, 0.56, 1.3, 0.76).box(
        DARK,
        0,
        0.5,
        0,
        0.2,
        0.07,
        0.4,
      ),
  },
  bookcase: {
    label: "Bookcase",
    group: "Living",
    size: [0.36, 1.1],
    color: WOOD,
    wall: true,
    make: (k, c) => {
      shelf(k, c, 1.1, 2, 5);
      for (let i = 0; i < 5; i++) books(k, 0, i * 0.392 + 0.04, 1, i * 5 + 1);
    },
  },
  fireplace: {
    label: "Fireplace",
    group: "Living",
    size: [0.5, 1.5],
    color: "#a65440",
    wall: true,
    make: (k, c) => {
      for (const s of [-1, 1]) k.box(c, 0, 0, s * 0.57, 0.46, 1, 0.36);
      k.box(c, 0, 0.7, 0, 0.46, 0.3, 0.8)
        .box(DARK, -0.2, 0, 0, 0.05, 0.7, 0.8)
        .box("#e8e0d0", 0, 1, 0, 0.5, 0.08, 1.56);
      k.cone("#ff8a2e", 0, 0.1, 0.05, 0.2, 0, 0.42, 5).cone(
        "#ffd24a",
        0.05,
        0.1,
        -0.06,
        0.11,
        0,
        0.28,
        5,
      );
      k.box("#5a3d28", 0, 0, 0, 0.16, 0.12, 0.6);
    },
  },
  piano: {
    label: "Piano",
    group: "Living",
    size: [0.65, 1.5],
    color: "#26221f",
    wall: true,
    make: (k, c) => {
      k.box(c, -0.15, 0, 0, 0.35, 1.2, 1.5)
        .box(c, 0.16, 0.6, 0, 0.32, 0.12, 1.5)
        .box(WHITE, 0.2, 0.72, 0, 0.18, 0.02, 1.3);
      for (const s of [-1, 1]) k.box(c, 0.26, 0, s * 0.7, 0.08, 0.6, 0.08);
      for (let i = 0; i < 12; i++) k.box("#111111", 0.16, 0.74, -0.58 + i * 0.105, 0.1, 0.02, 0.04);
    },
  },

  table: {
    label: "Dining table",
    group: "Kitchen",
    size: [0.9, 1.7],
    color: WOOD,
    make: (k, c) => legs(k, c, 0.9, 1.7, 0.7, 0.08).box(c, 0, 0.7, 0, 0.9, 0.06, 1.7),
  },
  chair: {
    label: "Chair",
    group: "Kitchen",
    size: [0.46, 0.46],
    color: "#c65f4a",
    make: (k, c) => chair(k, c),
  },
  cafe: {
    label: "Café table",
    group: "Kitchen",
    size: [1.7, 0.75],
    color: "#5d8a6a",
    make: (k, c) => {
      k.cone(DARK, 0, 0, 0, 0.24, 0.24, 0.03, 10)
        .cone(DARK, 0, 0, 0, 0.04, 0.04, 0.72)
        .cone(WHITE, 0, 0.72, 0, 0.38, 0.38, 0.04, 12);
      chair(k, c, -0.62);
      const other = new Kit();
      chair(other, c, -0.62);
      k.m.place(other.m, 0, 0, 0, Math.PI);
    },
  },
  counter: {
    label: "Worktop",
    group: "Kitchen",
    size: [0.62, 1.2],
    color: "#8fb0a4",
    wall: true,
    make: (k, c) => counter(k, c, 1.2),
  },
  sink: {
    label: "Kitchen sink",
    group: "Kitchen",
    size: [0.62, 1.2],
    color: "#8fb0a4",
    wall: true,
    make: (k, c) =>
      counter(k, c, 1.2)
        .box(METAL, 0.02, 0.921, 0, 0.4, 0.01, 0.62)
        .box("#8b9296", 0.02, 0.932, 0, 0.32, 0.004, 0.54)
        .beam(METAL, [-0.2, 0.92, 0], [-0.2, 1.18, 0], 0.03)
        .beam(METAL, [-0.2, 1.18, 0], [0, 1.14, 0], 0.03),
  },
  stove: {
    label: "Stove",
    group: "Kitchen",
    size: [0.62, 0.62],
    color: WHITE,
    wall: true,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.6, 0.9, 0.6)
        .box(DARK, 0, 0.9, 0, 0.6, 0.02, 0.6)
        .box(DARK, 0.3, 0.2, 0, 0.02, 0.4, 0.46)
        .box(METAL, 0.33, 0.65, 0, 0.03, 0.03, 0.46);
      for (const x of [-0.14, 0.14])
        for (const z of [-0.14, 0.14]) k.cone("#6a3a34", x, 0.92, z, 0.09, 0.09, 0.01, 8);
    },
  },
  fridge: {
    label: "Fridge",
    group: "Kitchen",
    size: [0.66, 0.7],
    color: "#d8dcdd",
    wall: true,
    make: (k, c) =>
      k
        .box(c, 0, 0.04, 0, 0.62, 0.66, 0.7)
        .box(c, 0, 0.72, 0, 0.62, 1.13, 0.7)
        .box(DARK, 0.33, 0.45, 0.28, 0.03, 0.2, 0.03)
        .box(DARK, 0.33, 0.8, 0.28, 0.03, 0.4, 0.03),
  },
  cabinet: {
    label: "Wall cabinet",
    group: "Kitchen",
    size: [0.36, 1.2],
    color: "#8fb0a4",
    wall: true,
    make: (k, c) =>
      k.box(c, 0, 1.45, 0, 0.36, 0.7, 1.2).box(DARK, 0.181, 1.45, 0, 0.004, 0.7, 0.015),
  },
  barstool: {
    label: "Bar stool",
    group: "Kitchen",
    size: [0.4, 0.4],
    color: "#b5483a",
    make: (k, c) =>
      k
        .cone(METAL, 0, 0, 0, 0.2, 0.2, 0.03, 10)
        .cone(METAL, 0, 0, 0, 0.03, 0.03, 0.72)
        .cone(c, 0, 0.7, 0, 0.19, 0.19, 0.08, 10),
  },

  bed: {
    label: "Double bed",
    group: "Bedroom",
    size: [2.14, 1.6],
    color: "#6d86b0",
    wall: true,
    make: (k, c) => bed(k, c, 1.6),
  },
  single: {
    label: "Single bed",
    group: "Bedroom",
    size: [2.14, 0.95],
    color: "#b06d7e",
    wall: true,
    make: (k, c) => bed(k, c, 0.95),
  },
  nightstand: {
    label: "Nightstand",
    group: "Bedroom",
    size: [0.42, 0.45],
    color: WOOD,
    wall: true,
    light: 0.8,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.4, 0.5, 0.45).box(DARK, 0.21, 0.32, 0, 0.02, 0.03, 0.12);
      k.cone(METAL, 0, 0.5, 0, 0.07, 0.03, 0.18, 8);
      shade(k, (s) => s.cone("#fff0c8", 0, 0.66, 0, 0.14, 0.09, 0.18, 8));
    },
  },
  wardrobe: {
    label: "Wardrobe",
    group: "Bedroom",
    size: [0.62, 1.5],
    color: "#e3d9c4",
    wall: true,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.6, 2.1, 1.5).box(DARK, 0.301, 0.06, 0, 0.004, 1.98, 0.015);
      for (const s of [-1, 1]) k.box(METAL, 0.32, 0.95, s * 0.07, 0.03, 0.22, 0.02);
    },
  },
  dresser: {
    label: "Dresser",
    group: "Bedroom",
    size: [0.48, 1.1],
    color: WOOD,
    wall: true,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.46, 0.85, 1.1);
      for (let i = 0; i < 3; i++)
        k.box("#1a1a1a", 0.232, 0.1 + i * 0.26, 0, 0.004, 0.012, 1).box(
          METAL,
          0.24,
          0.2 + i * 0.26,
          0,
          0.02,
          0.03,
          0.24,
        );
    },
  },

  toilet: {
    label: "Toilet",
    group: "Bathroom",
    size: [0.68, 0.42],
    color: WHITE,
    wall: true,
    make: (k, c) =>
      k
        .box(c, -0.24, 0.4, 0, 0.2, 0.4, 0.42)
        .cone(c, 0.08, 0, 0, 0.14, 0.23, 0.4, 8)
        .cone(c, 0.08, 0.4, 0, 0.24, 0.24, 0.05, 8)
        .box(c, -0.12, 0, 0, 0.3, 0.4, 0.22),
  },
  basin: {
    label: "Washbasin",
    group: "Bathroom",
    size: [0.48, 0.62],
    color: WHITE,
    wall: true,
    make: (k, c) =>
      k
        .box(c, 0, 0.72, 0, 0.46, 0.14, 0.62)
        .box("#c9d6da", 0.03, 0.862, 0, 0.3, 0.004, 0.44)
        .box(c, -0.08, 0, 0, 0.18, 0.72, 0.2)
        .beam(METAL, [-0.16, 0.86, 0], [-0.04, 0.98, 0], 0.03)
        .box("#a9c4cf", -0.22, 1.2, 0, 0.03, 0.75, 0.55),
  },
  bath: {
    label: "Bathtub",
    group: "Bathroom",
    size: [0.78, 1.7],
    color: WHITE,
    wall: true,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.78, 0.1, 1.7).box("#9cc9d8", 0, 0.38, 0, 0.66, 0.02, 1.56);
      for (const s of [-1, 1])
        k.box(c, s * 0.36, 0, 0, 0.06, 0.56, 1.7).box(c, 0, 0, s * 0.81, 0.78, 0.56, 0.08);
      k.beam(METAL, [0, 0.56, -0.8], [0, 0.72, -0.66], 0.04);
    },
  },
  shower: {
    label: "Shower",
    group: "Bathroom",
    size: [0.9, 0.9],
    color: "#bcd8e0",
    wall: true,
    make: (k, c) => {
      k.box(WHITE, 0, 0, 0, 0.9, 0.08, 0.9)
        .beam(METAL, [-0.4, 0.9, 0], [-0.4, 2.1, 0], 0.03)
        .beam(METAL, [-0.4, 2.1, 0], [-0.15, 2.05, 0], 0.03)
        .cone(METAL, -0.14, 1.98, 0, 0.11, 0.05, 0.06, 8);
      for (const s of [-1, 1])
        k.box(c, 0, 0.08, s * 0.44, 0.9, 1.9, 0.02).box(
          METAL,
          0.44,
          0.08,
          s * 0.44,
          0.03,
          1.92,
          0.03,
        );
    },
  },

  desk: {
    label: "Desk",
    group: "Work and shop",
    size: [0.7, 1.4],
    color: WOOD,
    wall: true,
    make: (k, c) =>
      screen(legs(k, DARK, 0.7, 1.4, 0.7).box(c, 0, 0.7, 0, 0.7, 0.04, 1.4), -0.2, 0.84, 0.6, 0.36)
        .box(DARK, -0.2, 0.74, 0, 0.16, 0.1, 0.12)
        .box("#d6d6d2", 0.1, 0.74, 0, 0.15, 0.02, 0.44),
  },
  officechair: {
    label: "Office chair",
    group: "Work and shop",
    size: [0.6, 0.6],
    color: "#3b4a5a",
    make: (k, c) =>
      k
        .cone(DARK, 0, 0, 0, 0.3, 0.06, 0.12, 5)
        .cone(METAL, 0, 0.1, 0, 0.03, 0.03, 0.34)
        .box(c, 0, 0.44, 0, 0.5, 0.08, 0.5)
        .box(c, -0.24, 0.56, 0, 0.06, 0.56, 0.46),
  },
  meeting: {
    label: "Meeting table",
    group: "Work and shop",
    size: [2.1, 2.8],
    color: "#c9a77a",
    make: (k, c) => {
      k.box(c, 0, 0.7, 0, 1.1, 0.06, 2.8)
        .box(DARK, 0, 0, -0.9, 0.6, 0.7, 0.08)
        .box(DARK, 0, 0, 0.9, 0.6, 0.7, 0.08);
      const side = new Kit();
      for (const z of [-0.9, 0, 0.9]) chair(side, "#3b4a5a", -0.8, z);
      k.m.place(side.m).place(side.m, 0, 0, 0, Math.PI);
    },
  },
  filing: {
    label: "Filing cabinet",
    group: "Work and shop",
    size: [0.55, 0.46],
    color: "#8d989e",
    wall: true,
    make: (k, c) => {
      k.box(c, 0, 0, 0, 0.54, 1.3, 0.46);
      for (let i = 0; i < 4; i++) k.box(DARK, 0.272, 0.18 + i * 0.31, 0, 0.01, 0.03, 0.16);
    },
  },
  checkout: {
    label: "Checkout",
    group: "Work and shop",
    size: [0.7, 1.8],
    color: "#b5654a",
    make: (k, c) =>
      k
        .box(c, 0, 0, 0, 0.66, 0.95, 1.8)
        .box("#e4ddcd", 0, 0.95, 0, 0.7, 0.05, 1.8)
        .box(DARK, -0.1, 1, 0.45, 0.3, 0.16, 0.36)
        .box("#8fd0a8", -0.05, 1.16, 0.45, 0.04, 0.2, 0.28),
  },
  goods: {
    label: "Shop shelf",
    group: "Work and shop",
    size: [0.4, 1.6],
    color: "#dcdcd6",
    wall: true,
    make: (k, c) => {
      shelf(k, c, 1.6, 1.8, 4);
      const g = ["#d2472f", "#e8b432", "#3f8f56", "#2f63b8", "#e98ab8", "#f2f0ea"];
      for (let r = 0; r < 4; r++)
        for (let i = 0; i < 7; i++)
          k.box(
            g[(i * 2 + r * 5) % 6],
            0.03,
            r * 0.44 + 0.04,
            -0.66 + i * 0.22,
            0.2,
            0.18 + ((i + r) % 3) * 0.06,
            0.16,
          );
    },
  },
  rack: {
    label: "Clothes rack",
    group: "Work and shop",
    size: [0.5, 1.4],
    color: "#b04b6a",
    make: (k, c) => {
      for (const s of [-1, 1])
        k.box(METAL, 0, 0, s * 0.66, 0.44, 0.04, 0.04).box(METAL, 0, 0, s * 0.66, 0.04, 1.5, 0.04);
      k.box(METAL, 0, 1.46, 0, 0.04, 0.04, 1.36);
      const g = [c, "#3c6a8f", "#e6dfd0", "#3c4149"];
      for (let i = 0; i < 9; i++)
        k.box(
          g[i % 4],
          0,
          0.62 + (i % 2) * 0.12,
          -0.52 + i * 0.13,
          0.42,
          0.8 - (i % 2) * 0.12,
          0.06,
        );
    },
  },
  arcade: {
    label: "Arcade machine",
    group: "Work and shop",
    size: [0.8, 0.7],
    color: "#5a3fa0",
    wall: true,
    make: (k, c) =>
      k
        .box(c, -0.05, 0, 0, 0.66, 0.95, 0.68)
        .box(c, -0.2, 0.95, 0, 0.36, 0.9, 0.68)
        .box("#5fe0ff", -0.01, 1.05, 0, 0.02, 0.48, 0.54)
        .box("#ffd23f", 0.02, 1.62, 0, 0.1, 0.2, 0.68)
        .box(DARK, 0.18, 0.95, 0, 0.36, 0.05, 0.66)
        .cone("#ff4a3a", 0.18, 1, -0.16, 0.03, 0.03, 0.12)
        .box("#ff4a3a", 0.2, 1, 0.12, 0.07, 0.03, 0.07),
  },

  rug: {
    label: "Rug",
    group: "Decoration",
    size: [1.7, 2.4],
    color: "#a8433a",
    make: (k, c) =>
      k
        .box(c, 0, 0, 0, 1.7, 0.02, 2.4)
        .box("#ead9b4", 0, 0.02, 0, 1.4, 0.004, 2.1)
        .box(c, 0, 0.024, 0, 1.24, 0.004, 1.94),
  },
  plant: {
    label: "Plant",
    group: "Decoration",
    size: [0.6, 0.6],
    color: "#c9744a",
    make: (k, c) =>
      k
        .cone(c, 0, 0, 0, 0.16, 0.22, 0.36, 8)
        .cone("#5a4030", 0, 0.2, 0, 0.03, 0.03, 0.5)
        .blob("#4b8a3c", 0, 1, 0, 0.36, 1.2)
        .blob("#5d9c48", 0.1, 1.35, 0.08, 0.22),
  },
  floorlamp: {
    label: "Floor lamp",
    group: "Decoration",
    size: [0.4, 0.4],
    color: "#ffe9b0",
    light: 1.6,
    make: (k, c) => {
      k.cone(DARK, 0, 0, 0, 0.17, 0.17, 0.03, 10).cone(DARK, 0, 0, 0, 0.02, 0.02, 1.45);
      shade(k, (s) => s.cone(c, 0, 1.4, 0, 0.22, 0.14, 0.28, 10));
    },
  },
  pendant: {
    label: "Ceiling lamp",
    group: "Decoration",
    size: [0.5, 0.5],
    color: "#ffe9b0",
    hangs: true,
    light: -0.95,
    make: (k, c) => {
      k.cone(DARK, 0, -0.6, 0, 0.012, 0.012, 0.6);
      shade(k, (s) => s.cone(c, 0, -0.85, 0, 0.26, 0.08, 0.26, 10));
    },
  },
  striplight: {
    label: "Strip light",
    group: "Decoration",
    size: [0.2, 1.5],
    color: "#f4fbff",
    hangs: true,
    light: -0.3,
    make: (k, c) => {
      k.box(METAL, 0, -0.06, 0, 0.2, 0.06, 1.5);
      shade(k, (s) => s.box(c, 0, -0.1, 0, 0.12, 0.04, 1.44));
    },
  },
  statue: {
    label: "Statue",
    group: "Decoration",
    size: [0.6, 0.6],
    color: "#dcd8cc",
    make: (k, c) =>
      k
        .box("#8b8a86", 0, 0, 0, 0.56, 0.7, 0.56)
        .cone(c, 0, 0.7, 0, 0.18, 0.1, 0.5, 7)
        .cone(c, 0, 1.15, 0, 0.12, 0.2, 0.4, 7)
        .blob(c, 0, 1.72, 0, 0.13, 1.2),
  },
  aquarium: {
    label: "Aquarium",
    group: "Decoration",
    size: [0.5, 1.2],
    color: DARK,
    wall: true,
    make: (k, c) =>
      k
        .box(c, 0, 0, 0, 0.46, 0.7, 1.2)
        .box("#4fb4d8", 0, 0.7, 0, 0.42, 0.52, 1.14)
        .box(c, 0, 1.22, 0, 0.46, 0.06, 1.2)
        .box("#ff8a2e", 0.215, 0.95, 0.2, 0.01, 0.06, 0.12)
        .box("#ffd23f", 0.215, 1.06, -0.25, 0.01, 0.05, 0.1)
        .box("#3f8f56", 0.215, 0.7, -0.45, 0.01, 0.3, 0.05),
  },
  washer: {
    label: "Washing machine",
    group: "Bathroom",
    size: [0.6, 0.6],
    color: WHITE,
    wall: true,
    make: (k, c) =>
      k
        .box(c, 0, 0, 0, 0.58, 0.85, 0.58)
        .box("#3b4046", 0.29, 0.2, 0, 0.02, 0.38, 0.38)
        .box("#8fb8c6", 0.3, 0.25, 0, 0.02, 0.28, 0.28)
        .box("#cfd6da", 0.29, 0.72, 0, 0.02, 0.1, 0.5),
  },
  springboard: {
    label: "Springboard",
    group: "Swimming pool",
    size: [3.6, 0.8],
    color: "#7fc7d9",
    poolside: true,
    stand: 0.9,
    ladders: [{ x: -1.7, side: 0, low: 0, high: 0.9 }],
    make: (k, c) => {
      k.box(c, 0.05, 0.84, 0, 3.5, 0.06, 0.56).box(METAL, -0.2, 0, 0, 0.3, 0.84, 0.4);
      for (const z of [-1, 1]) {
        k.beam(METAL, [-1.5, 0, z * 0.28], [-1.5, 0.84, z * 0.28], 0.06);
        k.beam(METAL, [-1.5, 1.6, z * 0.34], [-0.5, 1.6, z * 0.34], 0.05);
        for (const x of [-1.5, -0.5]) k.beam(METAL, [x, 0.84, z * 0.34], [x, 1.6, z * 0.34], 0.05);
      }
      rungs(k, -1.72, 0, 0, 0.9);
    },
  },
  board3: {
    label: "3 m board",
    group: "Swimming pool",
    size: [3.8, 1.4],
    color: "#7fc7d9",
    poolside: true,
    stand: 3,
    ladders: [{ x: -1.8, side: 0, low: 0, high: 3 }],
    make: (k, c) => {
      platform(k, METAL, -1.8, 0, 3, 1.3);
      k.box(c, 0.6, 2.94, 0, 2.5, 0.06, 0.56);
      rungs(k, -1.82, 0, 0, 3);
    },
  },
  tower5: {
    label: "5 m tower",
    group: "Swimming pool",
    size: [4, 2.1],
    color: "#e9ecea",
    poolside: true,
    stand: 5,
    ladders: [{ x: -1.9, side: 0, low: 0, high: 5 }],
    make: (k, c) => {
      platform(k, c, -1.9, 1.7, 5, 2);
      rungs(k, -1.92, 0, 0, 5);
    },
  },
  tower10: {
    label: "10 m tower",
    group: "Swimming pool",
    size: [5.6, 2.5],
    color: "#e9ecea",
    poolside: true,
    stand: 10,
    ladders: [
      { x: -2.7, side: -0.6, low: 0, high: 5 },
      { x: -1.1, side: 0.6, low: 5, high: 10 },
    ],
    make: (k, c) => {
      platform(k, c, -2.7, 1.2, 5, 2.4, -0.3);
      platform(k, c, -1.1, 2.2, 10, 2.4);
      rungs(k, -2.72, -0.6, 0, 5);
      rungs(k, -1.12, 0.6, 5, 10);
    },
  },
  lounger: {
    label: "Sun lounger",
    group: "Swimming pool",
    size: [1.9, 0.7],
    color: WHITE,
    make: (k, c) => {
      legs(k, METAL, 1.7, 0.6, 0.3).box(c, 0.25, 0.3, 0, 1.3, 0.06, 0.64);
      k.beam(c, [-0.4, 0.34, -0.16], [-0.86, 0.78, -0.16], 0.3);
      k.beam(c, [-0.4, 0.34, 0.16], [-0.86, 0.78, 0.16], 0.3);
    },
  },
  lifebuoy: {
    label: "Lifebuoy",
    group: "Swimming pool",
    size: [0.2, 0.8],
    color: "#e2543a",
    wall: true,
    make: (k, c) => {
      const p = (i: number): [number, number, number] => {
        const t = (i / 12) * Math.PI * 2;
        return [0, 1.4 + Math.sin(t) * 0.3, Math.cos(t) * 0.3];
      };
      for (let i = 0; i < 12; i++) k.beam(i % 3 ? c : WHITE, p(i), p(i + 1), 0.11);
      k.box(WHITE, -0.07, 1, 0, 0.04, 0.8, 0.76);
    },
  },
  column: {
    label: "Column",
    group: "Decoration",
    size: [0.5, 0.5],
    color: "#e4ded0",
    make: (k, c) =>
      k
        .box(c, 0, 0, 0, 0.5, 0.14, 0.5)
        .cone(c, 0, 0.14, 0, 0.19, 0.16, 2.3, 10)
        .box(c, 0, 2.44, 0, 0.5, 0.12, 0.5),
  },
};

const cache = new Map<string, MeshBuilder>();
/** Keys: "kit", and "shade" for lamp shades. */
export const furnitureMesh = (kind: string, color: string): MeshBuilder => {
  const key = `${kind} ${color}`;
  let m = cache.get(key);
  if (!m) {
    const k = new Kit();
    (FURNITURE[kind] ?? FURNITURE.chair).make(k, color);
    cache.set(key, (m = k.m));
  }
  return m;
};
