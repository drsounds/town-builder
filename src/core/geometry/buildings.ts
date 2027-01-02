import type { Building, BuildingStyle, V2 } from "../doc/types";
import { at, MeshBuilder, type P3 } from "./MeshBuilder";
import { triangulate } from "./ground";
import { rgb } from "./objects";
import {
  add,
  area,
  boxOf,
  centroid,
  clamp,
  cross,
  dist,
  dot,
  lerp,
  lerp2,
  norm,
  perp,
  sub,
  type Ring,
} from "./poly";

// Buildings from their outline. Every form is lofted from copies of the
// outline at rising heights, so any outline works with any form. Local space,
// feet at y = 0.

export const FLOOR_H: Record<BuildingStyle, number> = {
  brick: 3.2,
  plaster: 3.3,
  office: 3.6,
  glass: 3.8,
  warehouse: 4.5,
  house: 2.9,
  futuristic: 3.8,
  retrofuture: 3.8,
  cyberpunk: 3.3,
  spaceage: 3.6,
};
/** Width of one window bay of the facade texture. */
const BAY = 3.2;
const PLINTH = 4;
const GREY: P3 = [0.3, 0.3, 0.3];
/** How many bays and floors the facade texture holds, where not one. */
const TILES: Partial<Record<BuildingStyle, number>> = { cyberpunk: 4 };

export const rectFootprint = (w: number, d: number): V2[] => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
];

type Slice = { ring: Ring; y: number };

/** The ring grown by k around c, and turned. */
const grow = (r: Ring, c: V2, k: number, turn = 0): Ring => {
  const [cos, sin] = [Math.cos(turn) * k, Math.sin(turn) * k];
  return r.map((p): V2 => {
    const [x, z] = sub(p, c);
    return [c[0] + x * cos - z * sin, c[1] + x * sin + z * cos];
  });
};
/** The ring with its corners cut until it is round. A square becomes nearly a circle. */
const rounded = (r: Ring): Ring => {
  let out = r;
  while (out.length < 16)
    out = out.flatMap((p, i) => {
      const q = out[(i + 1) % out.length];
      return [lerp2(p, q, 0.25), lerp2(p, q, 0.75)];
    });
  return out;
};
/** The ring moved outwards by d meters. */
export const outset = (r: Ring, d: number): Ring =>
  r.map((p, i) => {
    const a = perp(norm(sub(r[(i + r.length - 1) % r.length], p)));
    const b = perp(norm(sub(p, r[(i + 1) % r.length])));
    const n = norm(add(a, b));
    return add(p, n, d / Math.max(0.4, dot(n, a)));
  });
const circle = (c: V2, r: number, n = 8): Ring =>
  Array.from({ length: n }, (_, i): V2 => {
    const t = ((i + 0.5) / n) * Math.PI * 2;
    return [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
  });
/** The ring of a shell at height y. */
const ringAt = (s: Slice[], y: number): Ring => {
  const i = Math.max(
    1,
    s.findIndex((k) => k.y >= y),
  );
  const [a, b] = [s[i - 1], s[i]];
  const t = clamp((y - a.y) / (b.y - a.y || 1), 0, 1);
  return a.ring.map((p, k) => lerp2(p, b.ring[k], t));
};
/** The same value from 0 to 1 for the same i, for details that vary. */
const noise = (i: number) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * One floor inside a building: where its floor is, how high it goes, the
 * outline that fits inside the walls all the way up, and how far the facade
 * stands out from that outline.
 */
export type Storey = { y: number; h: number; ring: Ring; reach: number };
/** Smaller than this (m²) there is no room for a room. */
const MIN_STOREY = 7;

const storeyCache = new Map<string, Storey[]>();
/** The floors inside a building, from the street up. */
export const storeysOf = (b: Building): Storey[] => {
  const { style, form, floors, shop, roof, footprint } = b;
  const key = JSON.stringify([style, form, floors, shop, roof, footprint]);
  let s = storeyCache.get(key);
  if (!s) {
    const k = new Sculptor(b);
    k.build();
    s = k.storeys.filter((t) => Math.abs(area(t.ring)) >= MIN_STOREY && t.h > 1.9);
    if (storeyCache.size > 300) storeyCache.clear();
    storeyCache.set(key, s);
  }
  return s;
};

/** Height of a basement, from its floor to the one above. */
export const BASEMENT_H = 3.2;
export const MOST_BASEMENTS = 3;
/** How many floors a building has below the street. What stands on legs has none. */
export const basementsOf = (b: Building): number => {
  const street = storeysOf(b)[0];
  return street && street.y < 0.5 ? clamp(b.basements ?? 1, 0, MOST_BASEMENTS) : 0;
};
export type Floors = Record<number, Storey | undefined>;
const floorCache = new WeakMap<Storey[], Floors[]>();
/** All floors by their level: 0 at the street, and the basements from -1 down. */
export const floorsOf = (b: Building): Floors => {
  const storeys = storeysOf(b);
  const n = basementsOf(b);
  let known = floorCache.get(storeys);
  if (!known) floorCache.set(storeys, (known = []));
  if (!known[n]) {
    const all: Floors = { ...storeys };
    for (let k = 1; k <= n; k++)
      all[-k] = { y: -k * BASEMENT_H, h: BASEMENT_H, ring: storeys[0].ring, reach: 0 };
    known[n] = all;
  }
  return known[n];
};
/** The levels of a building's floors, from the lowest up. */
export const levelsOf = (b: Building): number[] => {
  const low = -basementsOf(b);
  return Array.from({ length: storeysOf(b).length - low }, (_, i) => low + i);
};
/** What people call a floor: 1, 2, 3 and so on, and B1, B2 below the street. */
export const floorName = (level: number) => (level < 0 ? `B${-level}` : `${level + 1}`);

/** Keys: "facade-<style>", "shopfront", "roof", "plinth", "plaster", "neon", "neon-sign". Tinted. */
export const buildingMesh = (b: Building): MeshBuilder => new Sculptor(b).build();

class Sculptor {
  private readonly m = new MeshBuilder();
  private readonly ring: Ring;
  private readonly c: V2;
  /** Radius of a circle as large as the outline. */
  private readonly radius: number;
  private readonly h: number;
  private readonly top: number;
  private readonly wall: P3;
  private readonly roofing: P3;
  private readonly accent: P3;
  private readonly facade: string;
  private readonly tile: number;
  /** Walls that the style's trim is put on. */
  private readonly shells: { slices: Slice[]; round: boolean }[] = [];
  readonly storeys: Storey[] = [];

  constructor(private readonly b: Building) {
    this.ring = area(b.footprint) > 0 ? b.footprint : [...b.footprint].reverse();
    this.c = centroid(this.ring);
    this.radius = Math.sqrt(Math.abs(area(this.ring)) / Math.PI);
    this.h = FLOOR_H[b.style];
    this.top = this.h * b.floors;
    this.wall = rgb(b.color);
    this.roofing = rgb(b.roofColor);
    this.accent = rgb(b.accent);
    this.facade = `facade-${b.style}`;
    this.tile = 1 / (TILES[b.style] ?? 1);
  }

  build(): MeshBuilder {
    switch (this.b.form) {
      case "steps":
        this.steps();
        break;
      case "taper":
        this.tower((t) => this.scaled(0.36 + 0.64 * (1 - t) ** 1.5), 12);
        break;
      case "twist": {
        const s = boxOf(this.ring);
        const [w, d] = [s.x1 - s.x0, s.z1 - s.z0];
        // Long outlines turn less, so that they don't swing far over the street.
        const turn =
          Math.min(Math.PI / 2, this.b.floors * 0.11) * (Math.min(w, d) / Math.max(w, d));
        this.tower((t) => grow(this.ring, this.c, 1 - 0.14 * t, turn * t), 24);
        break;
      }
      case "pods":
        this.pods();
        break;
      case "dome":
        this.dome();
        break;
      case "saucer":
        this.saucer();
        break;
      case "rocket":
        this.rocket();
        break;
      default:
        this.block();
    }
    this.trim();
    return this.m;
  }

  // ---------- forms ----------

  private scaled = (k: number) => grow(this.ring, this.c, k);

  private block() {
    const { ring, top } = this;
    const base = this.ground(ring);
    if (top > base + 0.1)
      this.shell([
        { ring, y: base },
        { ring, y: top },
      ]);
    this.roof(ring, top);
  }

  /** Each part stands back from the one below it. */
  private steps() {
    const base = this.ground(this.ring);
    let left = Math.max(1, Math.round((this.top - base) / this.h));
    const step = (this.top - base) / left;
    const tiers = Math.min(4, left);
    let y = base;
    for (let i = 0; i < tiers; i++) {
      const ring = this.scaled(1 - i * 0.2);
      const last = i === tiers - 1;
      const take = last ? left : clamp(Math.round(left * 0.42), 1, left - (tiers - 1 - i));
      left -= take;
      const to = last ? this.top : y + take * step;
      if (to > y + 0.1)
        this.shell([
          { ring, y },
          { ring, y: to },
        ]);
      if (last) this.roof(ring, to);
      else this.flat(ring, to, "roof", this.roofing);
      y = to;
    }
  }

  private tower(at: (t: number) => Ring, most: number) {
    const base = this.ground(this.ring);
    const n = clamp(this.b.floors, 4, most);
    const slices = Array.from({ length: n + 1 }, (_, i) => ({
      ring: at(i / n),
      y: lerp(base, this.top, i / n),
    }));
    if (this.top > base + 0.1) this.shell(slices);
    this.roof(slices[n].ring, this.top);
  }

  /** Living capsules plugged into a core. */
  private pods() {
    const { ring, top } = this;
    const core = outset(ring, -Math.min(2.2, this.radius * 0.35));
    const base = this.ground(ring);
    if (top <= base + 0.1) return this.roof(ring, top);
    if (base) this.flat(ring, base, "roof", this.roofing);
    else this.plinth(core);
    this.shell([
      { ring: core, y: base },
      { ring: core, y: top },
    ]);
    this.roof(core, top);
    const levels = clamp(Math.round((top - base) / this.h), 1, 18);
    const high = (top - base) / levels;
    let seed = Math.round(this.radius * 10);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const [cp, cq] = [core[i], core[(i + 1) % ring.length]];
      const out = perp(norm(sub(p, q)));
      const n = clamp(Math.round(dist(p, q) / 4), 1, 12);
      for (let j = 0; j < n; j++)
        for (let l = 0; l < levels; l++) {
          const r = noise(++seed);
          if (r < 0.14) continue;
          const [s, e] = [(j + 0.05) / n, (j + 0.95) / n];
          const back = -noise(seed + 500) * 1.1;
          const [o0, o1] = [add(lerp2(p, q, s), out, back), add(lerp2(p, q, e), out, back)];
          const box = [o0, o1, lerp2(cp, cq, e), lerp2(cp, cq, s)];
          const [y0, y1] = [base + l * high + 0.15, base + (l + 1) * high - 0.15];
          const color = r > 0.93 ? this.accent : r > 0.6 ? this.roofing : this.wall;
          // One window bay in front, bare walls at the sides.
          const t = this.tile;
          const [u, v] = [Math.floor(r * 40) * t, Math.floor(r * 90) * t];
          this.quad(this.facade, o0, o1, y0, y1, [u + t, v], [u, v + t], color);
          this.quad("plaster", o1, box[2], y0, y1, [0, 0], [0.5, 1], color);
          this.quad("plaster", box[3], o0, y0, y1, [0, 0], [0.5, 1], color);
          for (const [y, up] of [
            [y0, -1],
            [y1, 1],
          ] as const) {
            const [a, b, c, d] = box.map((k) => at(k, y));
            this.m.facing("plaster", [0, up, 0], a, b, c, [0, 0], [1, 0], [1, 1], color);
            this.m.facing("plaster", [0, up, 0], a, c, d, [0, 0], [1, 1], [0, 1], color);
          }
        }
    });
  }

  private dome() {
    const r = rounded(this.ring);
    const base = this.ground(r);
    const n = 9;
    const slices = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * 0.95 * (Math.PI / 2);
      return {
        ring: grow(r, this.c, Math.cos(a)),
        y: lerp(base, this.top, Math.sin(a) / Math.sin(0.95 * (Math.PI / 2))),
      };
    });
    if (this.top <= base + 0.1) return this.roof(r, this.top);
    this.shell(slices.slice(0, 6), true);
    this.loft("plaster", slices.slice(5), this.roofing);
    this.flat(slices[n].ring, this.top, "plaster", this.roofing);
    this.needle(this.top - 0.2, this.radius * 0.35);
  }

  /** A flying saucer: on legs when it is low, on a stem when it is high. */
  private saucer() {
    const r = rounded(this.ring);
    const ring = (k: number) => grow(r, this.c, k);
    const thick = clamp(this.radius * 0.62, 3, Math.max(3, this.top * 0.6));
    const top = Math.max(this.top, thick + 2.4);
    const low = top - thick;
    const y = (t: number) => low + thick * t;
    const slices = (list: V2[]) => list.map(([k, t]) => ({ ring: ring(k), y: y(t) }));
    this.flat(ring(0.22), low, "plaster", this.wall, -1);
    this.loft(
      "plaster",
      slices([
        [0.22, 0],
        [0.72, 0.16],
        [0.96, 0.34],
      ]),
      this.wall,
    );
    // The rim, with windows all around.
    this.band(ring(0.96), y(0.34), 0.35, 0.3, "neon", this.accent);
    const v = Math.max(1, Math.round((thick * 0.26) / this.h));
    this.loft(
      this.facade,
      slices([
        [0.96, 0.34],
        [0.9, 0.6],
      ]),
      this.wall,
      (t) => ((t - y(0.34)) / (thick * 0.26)) * v,
    );
    this.loft(
      "plaster",
      slices([
        [1, 0.6],
        [0.74, 0.74],
        [0.4, 0.84],
      ]),
      this.roofing,
    );
    this.loft(
      "plaster",
      slices([
        [0.9, 0.6],
        [1, 0.6],
      ]),
      this.roofing,
    );
    // The bridge on top.
    this.loft(
      this.facade,
      slices([
        [0.34, 0.83],
        [0.3, 0.93],
      ]),
      this.wall,
      (t) => (t - y(0.83)) / (thick * 0.1),
    );
    this.loft(
      "plaster",
      slices([
        [0.3, 0.93],
        [0.2, 0.98],
        [0.05, 1],
      ]),
      this.roofing,
    );
    this.flat(ring(0.05), top, "plaster", this.roofing);
    this.needle(top - 0.1, this.radius * 0.45);

    // Inside: the deck behind the windows, and the stem up to it.
    const deck = { y: y(0.17), h: thick * 0.56, ring: ring(0.71), reach: this.radius * 0.3 };
    const hall = this.b.shop && low > this.h * 1.6 ? Math.min(this.top, this.h * 1.15) : 0;
    const shaft = { y: hall, h: deck.y - hall, ring: ring(low < 9 ? 0.18 : 0.13), reach: 0.3 };

    const legs = low < 9;
    if (legs)
      for (let i = 0; i < r.length; i += Math.ceil(r.length / 6)) {
        const leg = (k: number) => lerp2(this.c, r[i], k);
        this.beam("plaster", at(leg(0.86), -PLINTH / 2), at(leg(0.6), y(0.14)), 0.4, this.wall);
      }
    const stem = [
      { ring: ring(legs ? 0.2 : 0.34), y: 0 },
      { ring: ring(legs ? 0.18 : 0.19), y: low * 0.35 },
      { ring: ring(legs ? 0.18 : 0.13), y: low * 0.7 },
      { ring: ring(0.2), y: low },
    ];
    this.plinth(stem[0].ring);
    this.loft("plaster", stem, this.wall);
    for (let i = 1; !legs && i < 4; i++) {
      const t = low * (0.25 * i);
      this.band(ringAt(stem, t), t, 0.4, 0.35, i === 2 ? "neon" : "plaster", this.accent);
    }
    if (hall) {
      const wide = ring(0.5);
      const roof = this.ground(wide);
      this.flat(wide, roof, "roof", this.roofing);
      this.band(wide, roof, 0.4, 0.5, "plaster", this.roofing);
    }
    this.storeys.push(shaft, deck);
  }

  /** A rocket on its launch pad. */
  private rocket() {
    const r = rounded(this.ring);
    const ring = (k: number) => grow(r, this.c, k);
    const y = (t: number) => this.top * t;
    const slices = (list: V2[]) => list.map(([k, t]) => ({ ring: ring(k), y: y(t) }));
    this.plinth(ring(0.44));
    this.loft(
      "plaster",
      slices([
        [0.44, 0],
        [0.5, 0.05],
        [0.44, 0.08],
      ]),
      this.roofing,
    );
    const body = slices([
      [0.44, 0.08],
      [0.56, 0.2],
      [0.62, 0.36],
      [0.6, 0.5],
      [0.5, 0.66],
    ]);
    this.shell(body, true);
    // The lowest floor reaches down to the pad, so that a door is at street level.
    this.storeys[0].h += this.storeys[0].y;
    this.storeys[0].y = 0;
    const nose = slices([
      [0.5, 0.66],
      [0.36, 0.78],
      [0.18, 0.89],
      [0.04, 1],
    ]);
    this.loft("plaster", nose, this.roofing);
    this.flat(nose[3].ring, this.top, "plaster", this.roofing);
    this.band(body[4].ring, y(0.66), 0.5, 0.25, "neon", this.accent);
    this.needle(this.top - 0.2, this.radius * 0.5);
    // Four fins, from the body out to the outline.
    const fin: V2[] = [
      [0.4, 0.06],
      [0.5, 0.44],
      [0.82, 0.24],
      [1, 0.1],
      [1, -0.01],
      [0.84, -0.01],
      [0.74, 0.08],
    ];
    for (let i = 0; i < 4; i++) {
      const tip = r[Math.round(((i + 0.5) * r.length) / 4) % r.length];
      const side = perp(norm(sub(tip, this.c)));
      const on = (k: V2, s: number) => at(add(lerp2(this.c, tip, k[0]), side, s * 0.22), y(k[1]));
      for (const s of [-1, 1])
        for (const t of triangulate([fin], () => 0))
          this.m.facing(
            "plaster",
            [side[0] * s, 0, side[1] * s],
            on(t.a, s),
            on(t.b, s),
            on(t.c, s),
            t.a,
            t.b,
            t.c,
            this.roofing,
          );
      fin.forEach((p, j) => {
        const q = fin[(j + 1) % fin.length];
        this.beam("plaster", on(p, 0), on(q, 0), 0.5, this.roofing);
      });
    }
  }

  // ---------- roofs ----------

  private roof(ring: Ring, top: number) {
    const { roof, style, floors } = this.b;
    if (roof === "gable" && ring.length === 4) return this.gable(ring, top);
    if (roof === "hip") return this.hip(ring, top);
    if (roof === "dome") {
      const s = boxOf(ring);
      const rise = Math.min(s.x1 - s.x0, s.z1 - s.z0) * 0.45;
      const c = centroid(ring);
      const slices = [0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 5) * 0.94 * (Math.PI / 2);
        return { ring: grow(ring, c, 0.96 * Math.cos(a)), y: top + rise * Math.sin(a) };
      });
      this.flat(ring, top, "roof", this.roofing);
      this.loft("plaster", slices, this.roofing);
      this.flat(slices[5].ring, slices[5].y, "plaster", this.roofing);
      return;
    }
    if (style === "spaceage") this.slab(ring, top);
    else this.parapet(ring, top);
    const r = Math.sqrt(Math.abs(area(ring)) / Math.PI);
    if (roof === "spire") return this.needle(top, Math.max(r, this.radius * 0.5) * 1.8);
    if (style === "cyberpunk") return this.clutter(centroid(ring), top, r);
    // The stairs up to the roof.
    if (style !== "spaceage" && floors > 3 && Math.abs(area(ring)) > 120)
      this.box("plaster", centroid(ring), top, top + 2.4, 4, 3, this.wall);
  }

  private gable(ring: Ring, top: number) {
    const { m } = this;
    // The ridge runs along the longer side.
    const r =
      dist(ring[0], ring[1]) >= dist(ring[1], ring[2])
        ? ring
        : [ring[1], ring[2], ring[3], ring[0]];
    const width = dist(r[1], r[2]);
    const ridge = top + width * 0.42;
    const long = norm(sub(r[1], r[0]));
    const eave = 0.45;
    const drop = eave * 0.42 * 2;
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
      this.slope([a, c, e1, e0]);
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
          this.roofing,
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
        this.wall,
      );
  }

  private hip(ring: Ring, top: number) {
    const c = centroid(ring);
    const size = boxOf(ring);
    const rise = Math.min(size.x1 - size.x0, size.z1 - size.z0) * 0.38;
    const eaves = ring.map((p) => at(add(p, norm(sub(p, c)), 0.6), top - 0.15));
    const peak = at(c, top + rise);
    if (ring.length !== 4) {
      eaves.forEach((p, i) => this.slope([p, eaves[(i + 1) % eaves.length], peak]));
      return;
    }
    const long = dist(ring[0], ring[1]) >= dist(ring[1], ring[2]) ? [0, 1, 2, 3] : [1, 2, 3, 0];
    const [A, B, C] = long.map((i) => ring[i]);
    const half = Math.max(0, (dist(A, B) - dist(B, C)) / 2);
    const d = norm(sub(B, A));
    const r0 = at(add(c, d, -half), top + rise);
    const r1 = at(add(c, d, half), top + rise);
    const [a, e, f, g] = long.map((i) => eaves[i]);
    this.slope([a, e, r1, r0]);
    this.slope([e, f, r1]);
    this.slope([f, g, r0, r1]);
    this.slope([g, a, r0]);
  }

  /** Flat roof inside a low parapet. */
  private parapet(ring: Ring, top: number) {
    const { m, wall } = this;
    this.flat(ring, top, "roof", this.roofing);
    const c = centroid(ring);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const pi = add(p, norm(sub(c, p)), 0.35);
      const qi = add(q, norm(sub(c, q)), 0.35);
      const u = dist(p, q) / 4;
      this.quad("plaster", p, q, top, top + 0.6, [u, 0], [0, 0.15], wall);
      this.quad("plaster", qi, pi, top, top + 0.6, [u, 0], [0, 0.15], wall);
      const cap = [at(p, top + 0.6), at(q, top + 0.6), at(qi, top + 0.6), at(pi, top + 0.6)];
      m.facing("plaster", [0, 1, 0], cap[0], cap[1], cap[2], [0, 0], [1, 0], [1, 1], wall);
      m.facing("plaster", [0, 1, 0], cap[0], cap[2], cap[3], [0, 0], [1, 1], [0, 1], wall);
    });
  }

  /** A thin roof that sweeps out over the walls. */
  private slab(ring: Ring, top: number) {
    const out = outset(ring, 1.3);
    this.loft(
      "plaster",
      [
        { ring, y: top },
        { ring: out, y: top + 0.7 },
        { ring: out, y: top + 1.05 },
      ],
      this.roofing,
    );
    this.flat(out, top + 1.05, "plaster", this.roofing);
  }

  /** A mast with rings and a light at its tip. */
  private needle(y: number, size: number) {
    const high = clamp(size, 2.5, 26);
    const w = clamp(high * 0.05, 0.14, 0.8);
    const { c } = this;
    this.loft(
      "plaster",
      [
        { ring: circle(c, w * 1.6), y },
        { ring: circle(c, w), y: y + high * 0.15 },
        { ring: circle(c, w * 0.3), y: y + high },
      ],
      this.roofing,
    );
    if (this.b.style === "retrofuture" || this.b.style === "spaceage")
      for (const [t, k] of [
        [0.35, 4],
        [0.52, 3],
        [0.68, 2],
      ]) {
        const at = y + high * t;
        this.loft(
          "plaster",
          [
            { ring: circle(c, w * 0.5), y: at - w * 0.5 },
            { ring: circle(c, w * k), y: at },
            { ring: circle(c, w * 0.5), y: at + w * 0.5 },
          ],
          this.accent,
        );
      }
    const b = Math.max(0.3, w * 0.9);
    this.loft(
      "neon",
      [
        { ring: circle(c, 0.02), y: y + high - b },
        { ring: circle(c, b), y: y + high },
        { ring: circle(c, 0.02), y: y + high + b },
      ],
      this.accent,
    );
  }

  /** Machines and aerials on a cyberpunk roof. */
  private clutter(c: V2, top: number, r: number) {
    if (r < 2) return;
    const s = r * 0.5;
    this.box("plaster", add(c, [s * 0.5, s * 0.2]), top, top + 2.6, s, s * 0.8, this.wall);
    this.box("plaster", add(c, [-s * 0.6, s * 0.4]), top, top + 1.4, s * 0.7, s * 0.7, GREY);
    this.box("plaster", add(c, [-s * 0.3, -s * 0.7]), top, top + 1.8, s * 0.9, s * 0.4, GREY);
    const mast = add(c, [s * 0.5, s * 0.2]);
    const high = top + 5 + r * 0.6;
    this.beam("plaster", at(mast, top + 2.6), at(mast, high), 0.18, GREY);
    this.beam("neon", at(mast, high), at(mast, high + 0.5), 0.35, this.accent);
    const dish = add(c, [-s * 0.6, s * 0.4]);
    this.beam("plaster", at(dish, top + 1.4), at(dish, top + 4), 0.12, GREY);
  }

  // ---------- trim ----------

  private trim() {
    const { style } = this.b;
    if (!["futuristic", "retrofuture", "cyberpunk", "spaceage"].includes(style)) return;
    this.shells.forEach(({ slices, round }, k) => {
      const [low, high] = [slices[0].y, slices[slices.length - 1].y];
      const size = { futuristic: 0.45, retrofuture: 0.9, cyberpunk: 0.28, spaceage: 0.55 }[
        style as "cyberpunk"
      ];
      // Ribs up the corners.
      if (!round && slices[0].ring.length <= 12)
        slices[0].ring.forEach((_, i) => {
          if (style === "cyberpunk" && (i + k) % 2) return;
          for (let j = 1; j < slices.length; j++)
            this.beam(
              style === "cyberpunk" ? "neon" : "plaster",
              at(slices[j - 1].ring[i], slices[j - 1].y),
              at(slices[j].ring[i], slices[j].y),
              size,
              { futuristic: this.wall, retrofuture: this.roofing, cyberpunk: this.accent }[
                style as "cyberpunk"
              ] ?? this.wall,
            );
        });
      // Bands around it.
      const line = (y: number, high: number, out: number, key: string, color: P3) =>
        this.band(ringAt(slices, y), y, high, out, key, color);
      if (high - low < 1) return;
      if (style === "spaceage") line(high - 0.45, 0.5, 0.14, "plaster", this.accent);
      else line(high - 0.3, 0.3, 0.14, "neon", this.accent);
      if (style === "retrofuture")
        for (let y = low + this.h * 3; y < high - this.h; y += this.h * 3)
          line(y, 0.7, 0.35, "plaster", this.roofing);
      if (style === "futuristic")
        for (let y = low + this.h * 5; y < high - this.h; y += this.h * 5)
          line(y, 0.22, 0.12, "neon", this.accent);
    });
    if (style === "cyberpunk") this.signs();
  }

  /** Neon signs standing out from the walls, and a screen. */
  private signs() {
    if (!["block", "steps", "pods"].includes(this.b.form) || this.top < 9) return;
    const sides = this.ring
      .map((p, i) => [p, this.ring[(i + 1) % this.ring.length]])
      .filter(([p, q]) => dist(p, q) > 6)
      .sort((s, t) => dist(t[0], t[1]) - dist(s[0], s[1]));
    // Steps stand back above the lowest part, where the signs have to stay.
    const top = this.shells[0]?.slices.at(-1)?.y ?? this.top;
    const low = this.h * 1.3;
    sides.slice(0, 4).forEach(([p, q], i) => {
      const out = perp(norm(sub(p, q)));
      const along = norm(sub(q, p));
      const high = Math.min(top - low - 0.8, 11, 3 + noise(i + this.b.floors) * 9);
      if (high < 2) return;
      const color = i % 2 ? this.accent : this.turned();
      if (i % 3 === 1 && this.b.form !== "pods") {
        // Flat on the wall.
        const w = Math.min(dist(p, q) * 0.5, high * 0.6);
        const a = add(add(p, along, dist(p, q) * 0.25), out, 0.18);
        const d = add(a, along, w);
        this.quad("neon-sign", a, d, low, low + high, [1, 0], [0, 1], color);
        return;
      }
      const a = add(
        add(p, along, dist(p, q) * (0.2 + 0.6 * noise(i * 7 + this.b.floors))),
        out,
        0.3,
      );
      const [b, t] = [add(a, out, 1.5), 0.14];
      const y1 = low + high;
      const [a0, b0] = [add(a, along, -t), add(b, along, -t)];
      const [a1, b1] = [add(a, along, t), add(b, along, t)];
      this.quad("neon-sign", a0, b0, low, y1, [1, 0], [0, 1], color, -1);
      this.quad("neon-sign", b1, a1, low, y1, [1, 0], [0, 1], color, -1);
      this.quad("neon", b0, b1, low, y1, [0, 0], [1, 1], color, -1);
      for (const y of [low + 0.4, y1 - 0.4])
        this.beam("plaster", at(add(a, out, -0.5), y), at(a, y), 0.16, GREY);
    });
  }

  /** A second light colour that goes with the first. */
  private turned(): P3 {
    const [r, g, b] = this.accent;
    return r > g ? [0.02, 0.75, 1] : b > r ? [1, 0.05, 0.4] : [b, r, g];
  }

  // ---------- parts ----------

  /** The foundation and the shops. Returns where the walls above them start. */
  private ground(ring: Ring): number {
    this.plinth(ring);
    if (!this.b.shop) return 0;
    const high = Math.min(this.top, this.h * 1.15);
    const round = ring !== this.ring;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      if (dist(p, q) < 0.05) return;
      const n = round ? dist(p, q) / 5 : Math.max(1, Math.round(dist(p, q) / 5));
      this.quad("shopfront", p, q, 0, high, [n, 0], [0, 1], this.wall);
    });
    this.storeys.push({ y: 0, h: high, ring, reach: 0 });
    return high;
  }
  private plinth(ring: Ring) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      this.quad("plinth", p, q, -PLINTH, 0, [dist(p, q) / 4, 0], [0, PLINTH / 4], GREY);
    });
  }

  /** A wall with windows, which also gets the style's trim. */
  private shell(slices: Slice[], round = false) {
    const [low, high] = [slices[0].y, slices[slices.length - 1].y];
    const floors = Math.max(1, Math.round((high - low) / this.h));
    this.loft(this.facade, slices, this.wall, (y) => ((y - low) / (high - low)) * floors, round);
    this.shells.push({ slices, round });
    const step = (high - low) / floors;
    const size = (r: Ring) => Math.abs(area(r));
    for (let i = 0; i < floors; i++) {
      const y = low + i * step;
      const [a, b] = [ringAt(slices, y), ringAt(slices, y + step)];
      const turned = this.b.form === "twist" ? 0.97 : 1;
      const ring = grow(size(a) < size(b) ? a : b, this.c, turned);
      const out = Math.max(...ring.map((p, k) => Math.max(dist(p, a[k]), dist(p, b[k]))));
      // Pods are plugged into the walls from outside.
      const pods = this.b.form === "pods" ? Math.min(2.2, this.radius * 0.35) + 0.15 : 0;
      this.storeys.push({ y, h: step, ring, reach: Math.max(out < 0.02 ? 0 : out, pods) });
    }
  }

  /**
   * Skin over rings of the same number of corners, from the lowest to the
   * highest. With `floorOf` it is a facade, with whole windows between corners
   * or, on round walls, as many as fit around it.
   */
  private loft(
    key: string,
    slices: Slice[],
    color: P3,
    floorOf?: (y: number) => number,
    round = true,
  ) {
    const wide = slices.reduce((a, b) =>
      dist(b.ring[0], this.c) > dist(a.ring[0], this.c) ? b : a,
    );
    const n = wide.ring.length;
    const lengths = wide.ring.map((p, i) => dist(p, wide.ring[(i + 1) % n]));
    const around = lengths.reduce((s, l) => s + l, 0);
    const bays = Math.max(3, Math.round(around / BAY));
    const scale = floorOf ? this.tile : 1;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const w = !floorOf
        ? lengths[i] / 4
        : round
          ? (lengths[i] / around) * bays
          : Math.max(1, Math.round(lengths[i] / BAY));
      const [ua, ub] = [(u + w) * scale, u * scale];
      u += w;
      if (lengths[i] < 0.05) continue;
      for (let k = 1; k < slices.length; k++) {
        const [a, b] = [slices[k - 1], slices[k]];
        const v = (y: number) => (floorOf ? floorOf(y) * scale : y / 4);
        const [p0, q0] = [at(a.ring[i], a.y), at(a.ring[j], a.y)];
        const [p1, q1] = [at(b.ring[i], b.y), at(b.ring[j], b.y)];
        const [va, vb] = [v(a.y), v(b.y)];
        this.m.tri(key, p0, q1, q0, [ua, va], [ub, vb], [ub, va], color);
        this.m.tri(key, p0, p1, q1, [ua, va], [ua, vb], [ub, vb], color);
      }
    }
  }

  /** A belt around the ring, centred on y. */
  private band(ring: Ring, y: number, high: number, out: number, key: string, color: P3) {
    const wide = outset(ring, out);
    const [a, b] = [y - high / 2, y + high / 2];
    this.loft(
      key,
      [
        { ring, y: a },
        { ring: wide, y: a },
        { ring: wide, y: b },
        { ring, y: b },
      ],
      color,
    );
  }

  /**
   * Upright wall over pq, facing away from the inside of the ring, or with
   * `side` -1 the other way. `a` and `b` are the texture coordinates of its
   * foot at p and its top at q.
   */
  private quad(
    key: string,
    p: V2,
    q: V2,
    y0: number,
    y1: number,
    a: V2,
    b: V2,
    color: P3,
    side = 1,
  ) {
    if (cross(p, q) === 0 && dist(p, q) < 0.01) return;
    const out = perp(norm(sub(p, q)));
    const d: P3 = [out[0] * side, 0, out[1] * side];
    this.m.facing(key, d, at(p, y0), at(q, y0), at(q, y1), a, [b[0], a[1]], b, color);
    this.m.facing(key, d, at(p, y0), at(q, y1), at(p, y1), a, b, [a[0], b[1]], color);
  }

  private flat(r: Ring, y: number, key: string, color: P3, up = 1) {
    const uv = (p: V2): V2 => [p[0] / 4, p[1] / 4];
    for (const t of triangulate([r], () => y))
      this.m.facing(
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

  private slope(pts: P3[]) {
    const uv = (p: P3): V2 => [(p[0] + p[2]) / 3, p[1] / 3 + (p[0] - p[2]) / 6];
    for (let i = 1; i + 1 < pts.length; i++)
      this.m.facing(
        "roof",
        [0, 1, 0],
        pts[0],
        pts[i],
        pts[i + 1],
        uv(pts[0]),
        uv(pts[i]),
        uv(pts[i + 1]),
        this.roofing,
      );
  }

  private box(key: string, p: V2, y0: number, y1: number, sx: number, sz: number, color: P3) {
    const k = new MeshBuilder();
    k.box(key, p, y0, y1, sx, sz);
    this.take(k, color);
  }
  private beam(key: string, a: P3, b: P3, size: number, color: P3) {
    const k = new MeshBuilder();
    k.beam(key, a, b, size);
    this.take(k, color);
  }
  private take(from: MeshBuilder, color: P3) {
    for (const [key, { positions: p }] of from.parts)
      for (let i = 0; i < p.length; i += 9) {
        const g = (j: number) => p.slice(i + j, i + j + 3) as P3;
        this.m.tri(key, g(0), g(3), g(6), [0, 0], [1, 0], [1, 1], color);
      }
  }
}
