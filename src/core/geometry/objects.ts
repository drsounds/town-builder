import type { Building, BuildingStyle, ShapeKind, V2 } from "../doc/types";
import { at, MeshBuilder, type P3 } from "./MeshBuilder";
import { add, area, boxOf, centroid, cross, dist, lerp2, norm, perp, sub, type Ring } from "./poly";
import { triangulate } from "./ground";

// Geometry for everything placed on the town: buildings from their outline,
// scenery from a few boxes and cones, and the basic shapes. Local space, feet
// at y = 0.

export const rgb = (hex: string): P3 => {
  const n = parseInt(hex.slice(1), 16);
  // Vertex colours are linear in three.js.
  const c = (v: number) => (v / 255) ** 2.2;
  return [c((n >> 16) & 255), c((n >> 8) & 255), c(n & 255)];
};

export const FLOOR_H: Record<BuildingStyle, number> = {
  brick: 3.2,
  plaster: 3.3,
  office: 3.6,
  glass: 3.8,
  warehouse: 4.5,
  house: 2.9,
};
/** Width of one window bay of the facade texture. */
const BAY = 3.2;
const PLINTH = 4;

export const rectFootprint = (w: number, d: number): V2[] => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
];

/** Keys: "facade-<style>", "shopfront", "roof", "plinth". Tinted by vertex colour. */
export const buildingMesh = (b: Building): MeshBuilder => {
  const m = new MeshBuilder();
  const ring: Ring = area(b.footprint) > 0 ? b.footprint : [...b.footprint].reverse();
  const h = FLOOR_H[b.style];
  const top = h * b.floors;
  const wall = rgb(b.color);
  const roof = rgb(b.roofColor);
  const grey: P3 = [0.3, 0.3, 0.3];
  const shopH = b.shop ? Math.min(top, h * 1.15) : 0;
  const face = (
    key: string,
    p: V2,
    q: V2,
    y0: number,
    y1: number,
    out: V2,
    u: number,
    v0: number,
    v1: number,
    color: P3,
  ) => {
    const d: P3 = [out[0], 0, out[1]];
    // u runs left to right as seen from outside, so signs read the right way.
    const right = cross(sub(q, p), out) > 0;
    const [ua, ub] = right ? [0, u] : [u, 0];
    m.facing(key, d, at(p, y0), at(q, y0), at(q, y1), [ua, v0], [ub, v0], [ub, v1], color);
    m.facing(key, d, at(p, y0), at(q, y1), at(p, y1), [ua, v0], [ub, v1], [ua, v1], color);
  };
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const length = dist(p, q);
    if (length < 0.05) return;
    const out = perp(norm(sub(p, q)));
    const bays = Math.max(1, Math.round(length / BAY));
    face("plinth", p, q, -PLINTH, 0, out, length / 4, 0, PLINTH / 4, grey);
    if (shopH)
      face("shopfront", p, q, 0, shopH, out, Math.max(1, Math.round(length / 5)), 0, 1, wall);
    if (top > shopH + 0.1)
      face(
        `facade-${b.style}`,
        p,
        q,
        shopH,
        top,
        out,
        bays,
        0,
        Math.max(1, Math.round((top - shopH) / h)),
        wall,
      );
  });
  const flat = (r: Ring, y: number, key: string, color: P3, up = 1) => {
    for (const t of triangulate([r], () => y)) {
      const uv = (p: V2): V2 => [p[0] / 4, p[1] / 4];
      m.facing(
        key,
        [0, up, 0],
        at(t.a, y),
        at(t.b, y),
        at(t.c, y),
        uv(t.a),
        uv(t.b),
        uv(t.c),
        color,
      );
    }
  };
  const slope = (pts: P3[], color: P3) => {
    for (let i = 1; i + 1 < pts.length; i++)
      m.facing(
        "roof",
        [0, 1, 0],
        pts[0],
        pts[i],
        pts[i + 1],
        ...([pts[0], pts[i], pts[i + 1]].map((p): V2 => [
          (p[0] + p[2]) / 3,
          p[1] / 3 + (p[0] - p[2]) / 6,
        ]) as [V2, V2, V2]),
        color,
      );
  };
  if (b.roof === "gable" && ring.length === 4) {
    // The ridge runs along the longer side.
    const r =
      dist(ring[0], ring[1]) >= dist(ring[1], ring[2])
        ? ring
        : [ring[1], ring[2], ring[3], ring[0]];
    const width = dist(r[1], r[2]);
    const ridge = top + width * 0.42;
    const long = norm(sub(r[1], r[0]));
    const eave = 0.45;
    const drop = (eave * 0.42 * 2) / 1;
    const m0 = lerp2(r[0], r[3], 0.5);
    const m1 = lerp2(r[1], r[2], 0.5);
    const e0 = at(add(m0, long, -eave), ridge);
    const e1 = at(add(m1, long, eave), ridge);
    for (const [p, q] of [
      [r[0], r[1]],
      [r[3], r[2]],
    ]) {
      const out = norm(sub(p, m0));
      const a = at(add(add(p, out, eave), long, -eave), top - drop);
      const c = at(add(add(q, out, eave), long, eave), top - drop);
      slope([a, c, e1, e0], roof);
      const under = [a, c, e1, e0];
      for (let i = 1; i < 3; i++)
        m.facing(
          "roof",
          [0, -1, 0],
          under[0],
          under[i],
          under[i + 1],
          [0, 0],
          [1, 0],
          [1, 1],
          roof,
        );
    }
    for (const [p, q, e, out] of [
      [r[0], r[3], m0, [-long[0], -long[1]]],
      [r[1], r[2], m1, long],
    ] as [V2, V2, V2, V2][])
      m.facing(
        "plaster",
        [out[0], 0, out[1]],
        at(p, top),
        at(q, top),
        at(e, ridge - 0.05),
        [0, 0],
        [width / 4, 0],
        [width / 8, 1],
        wall,
      );
  } else if (b.roof === "hip" && ring.length >= 3) {
    const c = centroid(ring);
    const size = boxOf(ring);
    const rise = Math.min(size.x1 - size.x0, size.z1 - size.z0) * 0.38;
    const eaves = ring.map((p) => at(add(p, norm(sub(p, c)), 0.6), top - 0.15));
    let ridge: [P3, P3] = [at(c, top + rise), at(c, top + rise)];
    if (ring.length === 4) {
      const long = dist(ring[0], ring[1]) >= dist(ring[1], ring[2]) ? [0, 1, 2, 3] : [1, 2, 3, 0];
      const [A, B, C, D] = long.map((i) => ring[i]);
      const half = Math.max(0, (dist(A, B) - dist(B, C)) / 2);
      const d = norm(sub(B, A));
      ridge = [at(add(c, d, -half), top + rise), at(add(c, d, half), top + rise)];
      const [a, e, f, g] = long.map((i) => eaves[i]);
      void C;
      void D;
      slope([a, e, ridge[1], ridge[0]], roof);
      slope([e, f, ridge[1]], roof);
      slope([f, g, ridge[0], ridge[1]], roof);
      slope([g, a, ridge[0]], roof);
    } else eaves.forEach((p, i) => slope([p, eaves[(i + 1) % eaves.length], ridge[0]], roof));
  } else {
    // Flat roof inside a low parapet.
    flat(ring, top, "roof", roof);
    const c = centroid(ring);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const out = perp(norm(sub(p, q)));
      const pi = add(p, norm(sub(c, p)), 0.35);
      const qi = add(q, norm(sub(c, q)), 0.35);
      face("plaster", p, q, top, top + 0.6, out, dist(p, q) / 4, 0, 0.15, wall);
      face("plaster", pi, qi, top, top + 0.6, [-out[0], -out[1]], dist(p, q) / 4, 0, 0.15, wall);
      const cap = [at(p, top + 0.6), at(q, top + 0.6), at(qi, top + 0.6), at(pi, top + 0.6)];
      m.facing("plaster", [0, 1, 0], cap[0], cap[1], cap[2], [0, 0], [1, 0], [1, 1], wall);
      m.facing("plaster", [0, 1, 0], cap[0], cap[2], cap[3], [0, 0], [1, 1], [0, 1], wall);
    });
    if (b.floors > 3 && Math.abs(area(ring)) > 120) {
      const k = new MeshBuilder();
      k.box("plaster", c, top, top + 2.4, 4, 3);
      for (const [key, part] of k.parts) {
        for (let i = 0; i < part.positions.length; i += 9) {
          const g = (j: number) => part.positions.slice(i + j, i + j + 3) as P3;
          m.tri(key, g(0), g(3), g(6), [0, 0], [1, 0], [1, 1], wall);
        }
      }
    }
  }
  return m;
};

// ---------- scenery ----------

/** Coloured low-poly kit: boxes and cones with the colour in the vertices. */
class Kit {
  readonly m = new MeshBuilder();
  box(hex: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    const tmp = new MeshBuilder();
    tmp.box("k", [x, z], y, y + h, w, d, [Math.cos(yaw), Math.sin(yaw)]);
    this.take(tmp, hex);
    return this;
  }
  beam(hex: string, a: P3, b: P3, size: number) {
    const tmp = new MeshBuilder();
    tmp.beam("k", a, b, size);
    this.take(tmp, hex);
    return this;
  }
  /** Tapered cylinder standing at (x, z); r1 = 0 makes a cone. */
  cone(
    hex: string,
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    h: number,
    n = 6,
    lid = true,
  ) {
    const c = rgb(hex);
    const p = (r: number, i: number, yy: number): P3 => {
      const t = ((i + 0.5) / n) * Math.PI * 2;
      return [x + Math.cos(t) * r, yy, z + Math.sin(t) * r];
    };
    for (let i = 0; i < n; i++) {
      const mid = ((i + 1) / n) * Math.PI * 2;
      const out: P3 = [Math.cos(mid), 0.01, Math.sin(mid)];
      const [a, b, d, e] = [p(r0, i, y), p(r0, i + 1, y), p(r1, i + 1, y + h), p(r1, i, y + h)];
      const z2: V2 = [0, 0];
      this.m.facing("kit", out, a, b, d, z2, z2, z2, c);
      if (r1 > 0) this.m.facing("kit", out, a, d, e, z2, z2, z2, c);
      if (lid && r1 > 0) this.m.facing("kit", [0, 1, 0], [x, y + h, z], d, e, z2, z2, z2, c);
      if (lid) this.m.facing("kit", [0, -1, 0], [x, y, z], a, b, z2, z2, z2, c);
    }
    return this;
  }
  blob(hex: string, x: number, y: number, z: number, r: number, squash = 1) {
    const h = r * squash;
    this.cone(hex, x, y - h * 0.8, z, r * 0.55, r, h * 0.7, 7);
    this.cone(hex, x, y - h * 0.1, z, r, r * 0.85, h * 0.5, 7, false);
    this.cone(hex, x, y + h * 0.4, z, r * 0.85, r * 0.25, h * 0.6, 7);
    return this;
  }
  private take(tmp: MeshBuilder, hex: string) {
    const c = rgb(hex);
    const part = tmp.parts.get("k")!;
    const u: V2 = [0, 0];
    for (let i = 0; i < part.positions.length; i += 9) {
      const g = (j: number) => part.positions.slice(i + j, i + j + 3) as P3;
      this.m.tri("kit", g(0), g(3), g(6), u, u, u, c);
    }
  }
}

export type SceneryDef = {
  label: string;
  group: "Nature" | "Street" | "Park" | "Vehicles";
  /** Blocks walking and driving into it. */
  solid: boolean;
  /** Spacing when drawn in a row. */
  gap: number;
  /** Lines up with the curb and faces the street. */
  curb?: boolean;
  make: (k: Kit) => void;
};

export const CAR_COLORS = [
  "#c8342b",
  "#2f63b8",
  "#e6c229",
  "#e9e9e4",
  "#3c4149",
  "#3f8f56",
  "#d9772e",
  "#7fb4c9",
];

/** Car body, nose towards +x, without wheels. */
const carBody = (k: Kit, hex: string) => {
  k.box(hex, 0, 0.35, 0, 4.2, 0.55, 1.8);
  k.box(hex, -0.2, 0.9, 0, 2.3, 0.1, 1.66);
  k.box("#26323d", -0.2, 0.95, 0, 2.15, 0.42, 1.56);
  k.box(hex, -0.25, 1.36, 0, 1.9, 0.08, 1.6);
  for (const s of [-1, 1]) {
    k.box("#fff3c4", 2.08, 0.58, s * 0.62, 0.08, 0.18, 0.36);
    k.box("#a11d1d", -2.08, 0.6, s * 0.62, 0.08, 0.18, 0.36);
  }
  k.box("#2b2d31", 2.1, 0.34, 0, 0.12, 0.2, 1.74);
  k.box("#2b2d31", -2.1, 0.34, 0, 0.12, 0.2, 1.74);
};
const wheel = (k: Kit, x: number, z: number) => {
  k.box("#17181a", x, 0, z, 0.66, 0.66, 0.24);
  k.box("#17181a", x, 0.1, z, 0.86, 0.46, 0.24);
  k.box("#a9adb2", x, 0.2, z + Math.sign(z) * 0.03, 0.3, 0.26, 0.24);
};
export const WHEELS: V2[] = [
  [1.32, 0.82],
  [1.32, -0.82],
  [-1.32, 0.82],
  [-1.32, -0.82],
];
export const carMesh = (hex: string) => {
  const k = new Kit();
  carBody(k, hex);
  for (const [x, z] of WHEELS) wheel(k, x, z);
  return k.m;
};

/** A person in parts, so that arms and legs can swing. Facing +x. */
export const personMeshes = () => {
  const part = (f: (k: Kit) => void) => {
    const k = new Kit();
    f(k);
    return k.m;
  };
  return {
    body: part((k) => {
      k.box("#2f6fa8", 0, 0.82, 0, 0.28, 0.6, 0.44);
      k.box("#e0ac86", 0, 1.45, 0, 0.24, 0.26, 0.22);
      k.box("#4a3020", -0.03, 1.66, 0, 0.3, 0.1, 0.27);
      k.box("#4a3020", -0.13, 1.5, 0, 0.06, 0.2, 0.26);
    }),
    leg: part((k) => {
      k.box("#3a3f4d", 0, -0.8, 0, 0.2, 0.82, 0.17);
      k.box("#222222", 0.05, -0.84, 0, 0.32, 0.1, 0.18);
    }),
    arm: part((k) => {
      k.box("#2f6fa8", 0, -0.3, 0, 0.15, 0.34, 0.13);
      k.box("#e0ac86", 0, -0.58, 0, 0.12, 0.28, 0.11);
    }),
  };
};

export const SCENERY: Record<string, SceneryDef> = {
  tree: {
    label: "Tree",
    group: "Nature",
    solid: true,
    gap: 9,
    make: (k) =>
      k
        .cone("#6b4a2f", 0, -0.3, 0, 0.26, 0.18, 2.6)
        .blob("#4f8f3a", 0, 3.9, 0, 1.9, 1.1)
        .blob("#5fa345", 0.7, 4.9, 0.4, 1.1),
  },
  birch: {
    label: "Birch",
    group: "Nature",
    solid: true,
    gap: 7,
    make: (k) => k.cone("#e4e1d8", 0, -0.3, 0, 0.17, 0.1, 4).blob("#8bb54a", 0, 4.6, 0, 1.3, 1.7),
  },
  pine: {
    label: "Pine",
    group: "Nature",
    solid: true,
    gap: 7,
    make: (k) =>
      k
        .cone("#5a3d28", 0, -0.3, 0, 0.22, 0.18, 1.5)
        .cone("#2f6b3c", 0, 1, 0, 1.8, 0.5, 2, 7)
        .cone("#347543", 0, 2.5, 0, 1.4, 0.35, 1.9, 7)
        .cone("#3b814b", 0, 4, 0, 0.95, 0, 2.1, 7),
  },
  palm: {
    label: "Palm",
    group: "Nature",
    solid: true,
    gap: 9,
    make: (k) => {
      k.cone("#8a6b45", 0, -0.3, 0, 0.24, 0.15, 6.3);
      for (let i = 0; i < 7; i++) {
        const t = (i / 7) * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        k.beam("#4c9a45", [0, 6, 0], [c * 1.5, 6.5, s * 1.5], 0.3).beam(
          "#3f8a3b",
          [c * 1.5, 6.5, s * 1.5],
          [c * 2.7, 5.5, s * 2.7],
          0.24,
        );
      }
    },
  },
  bush: {
    label: "Bush",
    group: "Nature",
    solid: false,
    gap: 2,
    make: (k) => k.blob("#4b8a3c", 0, 0.5, 0, 0.8, 0.9).blob("#5d9c48", 0.6, 0.4, 0.3, 0.55),
  },
  hedge: {
    label: "Hedge",
    group: "Nature",
    solid: true,
    gap: 2,
    make: (k) => k.box("#3f7a36", 0, -0.2, 0, 2.02, 1.4, 0.8),
  },
  flowers: {
    label: "Flower bed",
    group: "Nature",
    solid: false,
    gap: 2.4,
    make: (k) => {
      k.box("#8c8a84", 0, -0.1, 0, 2.2, 0.35, 1.2).box("#4d3a28", 0, 0.1, 0, 2, 0.18, 1);
      const c = ["#e4534a", "#f2c84b", "#e98ab8", "#ffffff"];
      for (let i = 0; i < 12; i++)
        k.cone(c[i % 4], -0.8 + (i % 6) * 0.32, 0.25, i < 6 ? -0.25 : 0.25, 0.05, 0.14, 0.32, 5);
    },
  },
  rock: {
    label: "Rock",
    group: "Nature",
    solid: true,
    gap: 3,
    make: (k) => k.blob("#8b8a86", 0, 0.5, 0, 1, 0.8).blob("#7a7975", 0.7, 0.3, 0.5, 0.6, 0.8),
  },
  lamp: {
    label: "Street lamp",
    group: "Street",
    solid: true,
    gap: 20,
    curb: true,
    make: (k) =>
      k
        .cone("#3d4a45", 0, -0.2, 0, 0.16, 0.12, 0.9)
        .cone("#3d4a45", 0, 0.6, 0, 0.08, 0.06, 4.9)
        .beam("#3d4a45", [0, 5.4, 0], [1.5, 5.7, 0], 0.1)
        .box("#3d4a45", 1.6, 5.64, 0, 0.8, 0.12, 0.3)
        .box("#fff0b8", 1.6, 5.56, 0, 0.66, 0.08, 0.22),
  },
  traffic: {
    label: "Traffic light",
    group: "Street",
    solid: true,
    gap: 20,
    curb: true,
    make: (k) =>
      k
        .cone("#3a3d40", 0, -0.2, 0, 0.09, 0.07, 3.4)
        .box("#23262a", 0.14, 2.3, 0, 0.22, 0.95, 0.32)
        .box("#d93b30", 0.26, 2.95, 0, 0.04, 0.2, 0.2)
        .box("#e8b432", 0.26, 2.68, 0, 0.04, 0.2, 0.2)
        .box("#3fae58", 0.26, 2.41, 0, 0.04, 0.2, 0.2),
  },
  sign: {
    label: "Road sign",
    group: "Street",
    solid: true,
    gap: 20,
    curb: true,
    make: (k) =>
      k
        .cone("#9aa0a4", 0, -0.2, 0, 0.05, 0.05, 2.7)
        .box("#2d62b0", 0.06, 1.9, 0, 0.05, 0.7, 0.7)
        .box("#ffffff", 0.09, 2.17, 0, 0.03, 0.14, 0.46),
  },
  hydrant: {
    label: "Hydrant",
    group: "Street",
    solid: true,
    gap: 20,
    curb: true,
    make: (k) =>
      k
        .cone("#c9382d", 0, -0.1, 0, 0.17, 0.14, 0.75)
        .cone("#c9382d", 0, 0.65, 0, 0.18, 0.05, 0.18)
        .box("#c9382d", 0, 0.38, 0, 0.14, 0.14, 0.5),
  },
  bin: {
    label: "Bin",
    group: "Street",
    solid: true,
    gap: 10,
    curb: true,
    make: (k) =>
      k
        .cone("#3f6a52", 0, -0.1, 0, 0.24, 0.29, 0.95, 8)
        .cone("#25292c", 0, 0.85, 0, 0.31, 0.31, 0.07, 8),
  },
  mailbox: {
    label: "Mailbox",
    group: "Street",
    solid: true,
    gap: 10,
    curb: true,
    make: (k) =>
      k.box("#e2b62c", 0, 0.75, 0, 0.4, 0.62, 0.5).box("#55585c", 0, -0.1, 0, 0.1, 0.9, 0.1),
  },
  busstop: {
    label: "Bus stop",
    group: "Street",
    solid: true,
    gap: 20,
    curb: true,
    make: (k) =>
      k
        .box("#50616b", -0.7, 0, 0, 0.1, 2.4, 3.6)
        .box("#a9c6d2", -0.64, 0.5, 0, 0.06, 1.6, 3.3)
        .box("#39454d", 0, 2.35, 0, 1.7, 0.12, 3.9)
        .box("#8a5a36", -0.35, 0.42, 0, 0.45, 0.08, 2.4)
        .box("#39454d", -0.35, 0, 0, 0.1, 0.42, 1.8)
        .box("#e0532f", 0.8, 2.47, 1.6, 0.12, 0.5, 0.6),
  },
  barrier: {
    label: "Barrier",
    group: "Street",
    solid: true,
    gap: 2.4,
    make: (k) =>
      k.box("#d8d6d0", 0, -0.1, 0, 2.4, 0.9, 0.3).box("#d2472f", 0, 0.45, 0, 2.42, 0.18, 0.32),
  },
  billboard: {
    label: "Billboard",
    group: "Street",
    solid: true,
    gap: 30,
    make: (k) =>
      k
        .cone("#4a4f54", 0, -0.3, -1.8, 0.14, 0.12, 4.2)
        .cone("#4a4f54", 0, -0.3, 1.8, 0.14, 0.12, 4.2)
        .box("#3b4046", 0, 3.4, 0, 0.3, 3.2, 7)
        .box("#f0c948", 0.16, 3.6, 0, 0.06, 2.8, 6.6)
        .box("#d0433a", 0.2, 4.2, -1.2, 0.05, 1.4, 2.6)
        .box("#2c5b93", 0.2, 4, 1.6, 0.05, 1, 2),
  },
  bench: {
    label: "Bench",
    group: "Park",
    solid: true,
    gap: 6,
    make: (k) =>
      k
        .box("#9a6a3c", 0, 0.42, 0, 0.5, 0.08, 1.8)
        .box("#9a6a3c", -0.26, 0.6, 0, 0.07, 0.4, 1.8)
        .box("#33383b", 0, -0.1, -0.7, 0.5, 0.52, 0.08)
        .box("#33383b", 0, -0.1, 0.7, 0.5, 0.52, 0.08),
  },
  fountain: {
    label: "Fountain",
    group: "Park",
    solid: true,
    gap: 20,
    make: (k) =>
      k
        .cone("#b9b4a8", 0, -0.3, 0, 3, 3, 0.9, 10, false)
        .cone("#9d998e", 0, -0.3, 0, 2.6, 2.6, 0.75, 10)
        .cone("#5fb2cf", 0, 0.4, 0, 2.6, 2.6, 0.08, 10)
        .cone("#b9b4a8", 0, 0.4, 0, 0.4, 0.25, 1.3, 8)
        .cone("#b9b4a8", 0, 1.6, 0, 0.3, 1.1, 0.35, 8)
        .cone("#9fdcee", 0, 1.9, 0, 0.3, 0.05, 1, 6),
  },
  fence: {
    label: "Fence",
    group: "Park",
    solid: true,
    gap: 2,
    make: (k) => {
      for (const y of [0.35, 0.8]) k.box("#e8e4da", 0, y, 0, 2, 0.1, 0.06);
      for (let i = 0; i < 5; i++) k.box("#f4f1ea", -0.8 + i * 0.4, -0.2, 0, 0.13, 1.25, 0.09);
    },
  },
  railing: {
    label: "Railing",
    group: "Park",
    solid: true,
    gap: 2,
    make: (k) => {
      k.box("#37434a", 0, 0.95, 0, 2, 0.07, 0.07).box("#37434a", 0, 0.15, 0, 2, 0.05, 0.05);
      for (let i = 0; i < 6; i++) k.box("#37434a", -0.83 + i * 0.333, -0.1, 0, 0.045, 1.05, 0.045);
    },
  },
  table: {
    label: "Picnic table",
    group: "Park",
    solid: true,
    gap: 5,
    make: (k) =>
      k
        .box("#a06f3f", 0, 0.72, 0, 1, 0.08, 2)
        .box("#a06f3f", 0.85, 0.42, 0, 0.35, 0.07, 2)
        .box("#a06f3f", -0.85, 0.42, 0, 0.35, 0.07, 2)
        .box("#7d5630", 0, -0.1, 0.6, 1.9, 0.5, 0.1)
        .box("#7d5630", 0, -0.1, -0.6, 1.9, 0.5, 0.1)
        .box("#7d5630", 0, 0.3, 0, 0.2, 0.44, 1.4),
  },
  kiosk: {
    label: "Kiosk",
    group: "Park",
    solid: true,
    gap: 10,
    make: (k) =>
      k
        .box("#d7584a", 0, -0.3, 0, 2.8, 1.4, 2.8)
        .box("#f3ead6", 0, 1.1, 0, 2.5, 1.5, 2.5)
        .box("#31404a", 1.24, 1.3, 0, 0.08, 1, 1.9)
        .cone("#d7584a", 0, 2.6, 0, 2.5, 0.2, 0.9, 4),
  },
  car: {
    label: "Parked car",
    group: "Vehicles",
    solid: true,
    gap: 6,
    curb: true,
    make: (k) => void (carBody(k, "#3f8f56"), WHEELS.forEach(([x, z]) => wheel(k, x, z))),
  },
  truck: {
    label: "Pickup",
    group: "Vehicles",
    solid: true,
    gap: 7,
    curb: true,
    make: (k) => {
      k.box("#b8402f", 0, 0.45, 0, 5, 0.5, 1.95)
        .box("#b8402f", 0.6, 0.95, 0, 1.7, 0.1, 1.85)
        .box("#26323d", 0.6, 1, 0, 1.6, 0.55, 1.75)
        .box("#b8402f", 0.55, 1.55, 0, 1.55, 0.09, 1.8);
      k.box("#8f3225", -1.4, 0.95, 0.9, 2.2, 0.4, 0.12)
        .box("#8f3225", -1.4, 0.95, -0.9, 2.2, 0.4, 0.12)
        .box("#8f3225", -2.45, 0.95, 0, 0.1, 0.4, 1.9);
      for (const [x, z] of [
        [1.6, 0.9],
        [1.6, -0.9],
        [-1.5, 0.9],
        [-1.5, -0.9],
      ])
        wheel(k, x, z);
    },
  },
  boat: {
    label: "Boat",
    group: "Vehicles",
    solid: true,
    gap: 10,
    make: (k) =>
      k
        .box("#f1efe8", -0.4, -0.3, 0, 4.4, 0.9, 1.9)
        .box("#f1efe8", 2.2, -0.2, 0, 1.2, 0.8, 1.1)
        .box("#8c5b34", -0.4, 0.6, 0, 4, 0.06, 1.6)
        .box("#3a6ea5", 0, 0.62, 0, 1.5, 0.9, 1.3),
  },
};

export const sceneryMesh = (kind: string) => {
  const k = new Kit();
  (SCENERY[kind] ?? SCENERY.rock).make(k);
  return k.m;
};

// ---------- basic shapes, one unit in size ----------

export const SHAPES: Record<ShapeKind, { label: string; size: P3 }> = {
  box: { label: "Box", size: [4, 4, 4] },
  cylinder: { label: "Cylinder", size: [4, 4, 4] },
  cone: { label: "Cone", size: [4, 4, 4] },
  sphere: { label: "Sphere", size: [4, 4, 4] },
  wedge: { label: "Ramp", size: [8, 2, 4] },
  stairs: { label: "Stairs", size: [4, 3, 4] },
  plane: { label: "Plate", size: [8, 0.2, 8] },
  pipe: { label: "Pipe", size: [4, 8, 4] },
};

export const shapeMesh = (shape: ShapeKind): MeshBuilder => {
  const m = new MeshBuilder();
  const u: [V2, V2, V2] = [
    [0, 0],
    [1, 0],
    [1, 1],
  ];
  const poly = (dir: P3, pts: P3[]) => {
    for (let i = 1; i + 1 < pts.length; i++)
      m.facing("shape", dir, pts[0], pts[i], pts[i + 1], ...u);
  };
  const ringAt = (r: number, y: number, n = 12): P3[] =>
    Array.from({ length: n }, (_, i): P3 => [
      Math.cos((i / n) * Math.PI * 2) * r,
      y,
      Math.sin((i / n) * Math.PI * 2) * r,
    ]);
  const band = (a: P3[], b: P3[], sign = 1) =>
    a.forEach((p, i) => {
      const j = (i + 1) % a.length;
      const mx = (p[0] + a[j][0] + b[i][0] + b[j][0]) * sign;
      const mz = (p[2] + a[j][2] + b[i][2] + b[j][2]) * sign;
      const dy = (Math.hypot(...[p[0], p[2]]) - Math.hypot(b[i][0], b[i][2])) * sign;
      poly([mx, dy, mz], [p, a[j], b[j], b[i]]);
    });
  switch (shape) {
    case "box":
    case "plane":
      m.box("shape", [0, 0], 0, 1, 1, 1, [1, 0], 1);
      break;
    case "cylinder":
      band(ringAt(0.5, 0), ringAt(0.5, 1));
      poly([0, 1, 0], ringAt(0.5, 1));
      poly([0, -1, 0], ringAt(0.5, 0));
      break;
    case "pipe":
      band(ringAt(0.5, 0), ringAt(0.5, 1));
      band(ringAt(0.42, 0), ringAt(0.42, 1), -1);
      band(
        ringAt(0.5, 1),
        ringAt(0.42, 1).map((p): P3 => [p[0], 1, p[2]]),
      );
      break;
    case "cone":
      ringAt(0.5, 0).forEach((p, i, r) => {
        const q = r[(i + 1) % r.length];
        poly([p[0] + q[0], 0.3, p[2] + q[2]], [p, q, [0, 1, 0]]);
      });
      poly([0, -1, 0], ringAt(0.5, 0));
      break;
    case "sphere": {
      const rings = [0, 1, 2, 3, 4, 5, 6].map((i) => {
        const t = (i / 6) * Math.PI;
        return ringAt(Math.max(0.0001, Math.sin(t) * 0.5), 0.5 - Math.cos(t) * 0.5, 10);
      });
      for (let i = 0; i < 6; i++)
        rings[i].forEach((p, k) => {
          const q = (k + 1) % 10;
          const pts = [p, rings[i][q], rings[i + 1][q], rings[i + 1][k]];
          const c: P3 = [0, 1, 2].map(
            (a) => pts.reduce((s, v) => s + v[a], 0) / 4 - (a === 1 ? 0.5 : 0),
          ) as P3;
          poly(c, pts);
        });
      break;
    }
    case "wedge": {
      const [a, b, c, d]: P3[] = [
        [-0.5, 0, -0.5],
        [0.5, 0, -0.5],
        [0.5, 0, 0.5],
        [-0.5, 0, 0.5],
      ];
      const e: P3 = [0.5, 1, -0.5];
      const f: P3 = [0.5, 1, 0.5];
      poly([0, -1, 0], [a, b, c, d]);
      poly([1, 0, 0], [b, c, f, e]);
      poly([-1, 1, 0], [a, e, f, d]);
      poly([0, 0, -1], [a, b, e]);
      poly([0, 0, 1], [d, c, f]);
      break;
    }
    case "stairs":
      for (let i = 0; i < 8; i++)
        m.box("shape", [-0.5 + (i + 0.5) / 8, 0], 0, (i + 1) / 8, 1 / 8, 1, [1, 0], 1);
      break;
  }
  return m;
};
