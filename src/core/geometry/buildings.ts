import type { Building, BuildingForm, BuildingStyle, V2 } from "../doc/types";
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
  neonoir: 3.5,
};
/** What goes when a building has no neon. */
const NEON_KEYS = ["neon", "neon-sign", "glow"];
/** How far the shine of neon reaches over the wall. */
const SPILL = 1.5;
/** Width of one window bay of the facade texture. */
const BAY = 3.2;
const PLINTH = 4;
const GREY: P3 = [0.3, 0.3, 0.3];
/** How many bays and floors the facade texture holds, where not one. */
const TILES: Partial<Record<BuildingStyle, number>> = { cyberpunk: 4, neonoir: 4 };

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

/**
 * Keys: "facade-<style>", "shopfront", "roof", "plinth", "plaster", "neon", "neon-sign", and
 * "glow" for the shine around neon, which is not part of the .glb. Tinted.
 */
export const buildingMesh = (b: Building): MeshBuilder => new Sculptor(b).build();

/** Forms with neon tubes of their own, whatever the style. */
const LIT_FORMS: BuildingForm[] = ["capsule", "discs", "lookout", "skybridge"];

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
  /** The second light colour. */
  private readonly second: P3;
  /** How far neon stands out from the walls. */
  private readonly proud: number;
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
    this.second = b.accent2 ? rgb(b.accent2) : this.turned();
    this.proud = b.style === "neonoir" ? 0.34 : 0.16;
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
      case "capsule":
        this.capsule();
        break;
      case "discs":
        this.discs();
        break;
      case "lookout":
        this.lookout();
        break;
      case "skybridge":
        this.skybridge();
        break;
      default:
        this.block();
    }
    this.trim();
    this.tubing();
    if (this.b.neon === "none") for (const k of NEON_KEYS) this.m.parts.delete(k);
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

  /** A round-topped tower on a flared foot, with its windows in tall panels. */
  private capsule() {
    const r = rounded(this.ring);
    const ring = (k: number) => grow(r, this.c, k);
    const base = this.ground(ring(this.b.shop ? 0.8 : 0.78));
    if (this.top <= base + 0.1) return this.roof(ring(0.8), this.top);
    const rest = this.top - base;
    let y = base;
    const wide = rest > this.h * 6;
    if (wide) {
      // The foot: a belt of windows, and the sweep up to the tower.
      const u = this.h;
      const sweep = (list: V2[], color: P3) =>
        this.loft(
          "plaster",
          list.map(([k, t]) => ({ ring: ring(k), y: base + t * u })),
          color,
        );
      if (!this.b.shop) this.flat(ring(0.94), base, "plaster", this.roofing, -1);
      sweep(
        [
          [this.b.shop ? 0.8 : 0.78, 0],
          [0.96, 0.15],
          [1, 0.35],
          [0.98, 0.5],
        ],
        this.roofing,
      );
      this.shell(
        [
          { ring: ring(0.97), y: base + u * 0.5 },
          { ring: ring(0.97), y: base + u * 1.5 },
        ],
        true,
      );
      sweep(
        [
          [1, 1.5],
          [0.98, 1.7],
          [0.86, 2],
          [0.77, 2.5],
          [0.735, 3.1],
          [0.72, 4],
        ],
        this.wall,
      );
      this.loft(
        "plaster",
        [
          { ring: ring(0.97), y: base + u * 1.5 },
          { ring: ring(1), y: base + u * 1.5 },
        ],
        this.wall,
      );
      this.band(ring(0.99), base + u * 0.42, 0.2, this.proud, "neon", this.second);
      // Inside, the sweep is a floor or two as well.
      for (const t of [1.5, 2.75]) {
        const k = { y: base + t * u, h: u * 1.25, ring: ring(t < 2 ? 0.76 : 0.71), reach: 0.3 };
        this.storeys.push(k);
      }
      y = base + u * 4;
    }
    const k = wide ? 0.72 : 0.78;
    // A low one keeps room to stand in below its dome.
    const left = this.top - y;
    const cap = Math.min(this.radius * k * 0.8, left * 0.45, Math.max(0.5, left - 2.4));
    const high = this.top - cap;
    const panels = this.panels(r);
    const slices = [0, 1, 2, 3, 4].map((i) => ({ ring: ring(k), y: lerp(y, high, i / 4) }));
    this.shell(slices, true, (side) => !panels.some((p) => p.includes(side)));
    const dome = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 5) * 0.96 * (Math.PI / 2);
      return { ring: ring(k * Math.cos(a)), y: high + (cap * Math.sin(a)) / Math.sin(1.508) };
    });
    this.band(ring(k), high, 0.7, 0.3, "plaster", this.roofing);
    this.loft("plaster", dome, this.roofing);
    this.flat(dome[5].ring, this.top, "plaster", this.roofing);
    this.needle(this.top - 0.2, this.radius * 0.5);
    this.band(ring(k), high - 0.75, 0.22, this.proud, "neon", this.accent);
    if (high - y > 5)
      panels.forEach((p, i) =>
        this.arch(
          slices,
          p[0],
          p[0] + p.length,
          y + 0.5,
          high - 1.6,
          i % 2 ? this.accent : this.second,
        ),
      );
  }

  /** The sides of a round wall that get windows: three in the middle of each long side of the outline. */
  private panels(r: Ring): number[][] {
    const n = this.ring.length;
    const sides = this.ring.map((p, i) => ({ p, q: this.ring[(i + 1) % n] }));
    const longest = Math.max(...sides.map(({ p, q }) => dist(p, q)));
    const out: number[][] = [];
    for (const { p, q } of sides) {
      if (dist(p, q) < longest * 0.4) continue;
      const m = lerp2(p, q, 0.5);
      let best = 0;
      let d = Infinity;
      r.forEach((a, i) => {
        const k = dist(lerp2(a, r[(i + 1) % r.length], 0.5), m);
        if (k < d) [best, d] = [i, k];
      });
      const at = [best - 1, best, best + 1].map((i) => (i + r.length) % r.length);
      if (!out.some((o) => o.some((i) => at.includes(i)))) out.push(at);
    }
    return out;
  }

  /** Decks of windows between thick round rims, each as wide as it likes. */
  private discs() {
    const r = rounded(this.ring);
    const rim = Math.min(1.1, this.radius * 0.14);
    const fit = 1 - rim / this.radius;
    const ring = (k: number) => grow(r, this.c, k * fit);
    const base = this.ground(ring(0.84));
    if (this.top <= base + 0.1) return this.roof(ring(0.84), this.top);
    const floors = Math.max(1, Math.round((this.top - base) / this.h));
    const tiers = clamp(Math.round(floors / 2.4), 1, 14);
    const widths = [1, 0.96, 0.84, 0.9, 0.78, 0.86, 0.74];
    const high = (this.top - base) / tiers;
    for (let i = 0; i < tiers; i++) {
      const y = base + i * high;
      const k = tiers > 1 ? widths[i % widths.length] : 1;
      const under = i ? widths[(i - 1) % widths.length] : 0.84;
      const most = Math.max(k, under);
      const wall = [
        { ring: ring(k * 0.97), y },
        { ring: ring(k * 0.97), y: y + high },
      ];
      this.shell(wall, true);
      // The rim under it, which also closes the step to the deck below.
      const lip = (out: number, t: number) => ({ ring: outset(ring(most), rim * out), y: y + t });
      this.loft(
        "plaster",
        [
          { ring: ring(under * 0.95), y: y - 0.55 },
          lip(0.5, -0.5),
          lip(0.95, -0.15),
          lip(0.95, 0.25),
          lip(0.4, 0.6),
          { ring: ring(k * 0.95), y: y + 0.65 },
        ],
        i % 3 === 1 ? this.roofing : this.wall,
      );
      if (i % 2 === 0)
        this.band(
          outset(ring(most), rim * 0.95),
          y + 0.05,
          0.2,
          0.1,
          "neon",
          i % 4 ? this.second : this.accent,
        );
    }
    const last = ring((tiers > 1 ? widths[(tiers - 1) % widths.length] : 1) * 0.97);
    this.band(last, this.top - 0.2, 0.9, rim * 0.8, "plaster", this.roofing);
    this.roof(last, this.top);
  }

  /** A slender tower that opens into a round deck with a view, and a smaller one on its way up. */
  private lookout() {
    const r = rounded(this.ring);
    const ring = (k: number) => grow(r, this.c, k);
    // Low ones have everything squeezed together.
    const u = Math.min(this.h, this.top / 5.5);
    const rim = this.top - u * 2.1;
    const foot = this.b.shop && this.top > this.h * 6 ? this.ground(ring(0.62)) : 0;
    if (foot) {
      this.flat(ring(0.62), foot, "roof", this.roofing);
      this.band(ring(0.62), foot, 0.5, 0.5, "plaster", this.roofing);
      this.band(ring(0.64), foot + 0.05, 0.2, 0.52, "neon", this.second);
    } else this.plinth(ring(0.5));
    const neck = rim - u * 1.6;
    const widths = (t: number) => 0.34 + 0.16 * (1 - t) ** 4;
    const stem = [0, 0.1, 0.25, 0.5, 0.75, 1].map((t) => ({
      ring: ring(widths(t)),
      y: lerp(foot, neck, t),
    }));
    this.shell(stem, true);
    // The underside, like a funnel.
    const skin = (list: V2[], color: P3) =>
      this.loft(
        "plaster",
        list.map(([k, y]) => ({ ring: ring(k), y })),
        color,
      );
    skin(
      [
        [0.34, neck],
        [0.37, neck + u * 0.4],
        [0.48, neck + u * 0.85],
        [0.78, neck + u * 1.25],
        [0.97, rim - u * 0.1],
        [0.97, rim],
        [0.92, rim],
      ],
      this.wall,
    );
    this.loft(
      this.facade,
      [
        { ring: ring(0.92), y: rim },
        { ring: ring(0.94), y: rim + u },
      ],
      this.wall,
      (y) => (y - rim) / u,
    );
    skin(
      [
        [0.94, rim + u],
        [1, rim + u],
        [0.99, rim + u * 1.2],
        [0.8, rim + u * 1.6],
        [0.45, rim + u * 1.95],
        [0.1, this.top],
      ],
      this.roofing,
    );
    this.flat(ring(0.1), this.top, "plaster", this.roofing);
    this.needle(this.top - 0.2, this.radius * 0.8);
    this.band(ring(0.97), rim - u * 0.05, 0.22, 0.1, "neon", this.second);
    this.band(ring(1), rim + u * 1.08, 0.22, 0.08, "neon", this.accent);
    if (neck - foot > this.h * 7) {
      // A balcony all around, halfway up.
      const y = lerp(foot, neck, 0.55);
      skin(
        [
          [0.34, y - 1.6],
          [0.44, y - 0.9],
          [0.56, y - 0.5],
          [0.57, y],
          [0.5, y + 0.25],
          [0.34, y + 0.3],
        ],
        this.roofing,
      );
      this.band(ring(0.57), y - 0.25, 0.2, 0.08, "neon", this.accent);
    }
    this.storeys.push({ y: rim, h: u, ring: ring(0.92), reach: this.radius * 0.03 });
  }

  /** A covered bridge between towers, along the longer side of the outline, on legs at its ends. */
  private skybridge() {
    const { c } = this;
    const n = this.ring.length;
    const [p, q] = this.ring
      .map((a, i) => [a, this.ring[(i + 1) % n]])
      .reduce((a, b) => (dist(b[0], b[1]) > dist(a[0], a[1]) ? b : a));
    const along = norm(sub(q, p));
    const across = perp(along);
    const reach = (d: V2) => {
      const v = this.ring.map((a) => dot(sub(a, c), d));
      return [Math.min(...v), Math.max(...v)];
    };
    const [x0, x1] = reach(along);
    const [z0, z1] = reach(across);
    const on = (x: number, z: number): V2 => add(add(c, along, x), across, z);
    const box = (x: number[], z: number[]): Ring => {
      const r = [on(x[0], z[0]), on(x[1], z[0]), on(x[1], z[1]), on(x[0], z[1])];
      return area(r) > 0 ? r : r.reverse();
    };
    const mid = (z0 + z1) / 2;
    const half = (z1 - z0) / 2;
    /** The outline of the tube, narrowed to k of its width. */
    const tube = (k: number) => box([x0, x1], [mid - half * k, mid + half * k]);
    const deck = this.h * (this.b.floors - 1);
    const sill = deck + this.h * 0.16;
    const eaves = deck + this.h * 0.74;
    const slab = Math.min(0.9, half * 0.4);
    const solid = (list: V2[], color: P3) =>
      this.loft(
        "plaster",
        list.map(([k, y]) => ({ ring: tube(k), y })),
        color,
      );
    this.flat(tube(0.7), deck - slab, "plaster", this.wall, -1);
    solid(
      [
        [0.7, deck - slab],
        [0.94, deck - slab * 0.5],
        [1, deck],
        [0.97, sill],
      ],
      this.wall,
    );
    this.loft(
      this.facade,
      [
        { ring: tube(0.95), y: sill },
        { ring: tube(0.9), y: eaves },
      ],
      this.wall,
      (y) => 0.16 + ((y - sill) / (eaves - sill)) * 0.76,
      false,
    );
    solid(
      [
        [0.92, eaves],
        [0.78, deck + this.h * 0.9],
        [0.45, this.top],
      ],
      this.roofing,
    );
    this.flat(tube(0.45), this.top, "plaster", this.roofing);
    // Hoops over the roof.
    const long = x1 - x0;
    const hoops = clamp(Math.round(long / 5), 1, 24);
    for (let i = 0; i <= hoops; i++) {
      const x = lerp(x0 + 0.2, x1 - 0.2, i / hoops);
      const arc = ([k, y]: V2) => at(on(x, mid + half * k), y);
      const pts: V2[] = [
        [-1, sill],
        [-0.93, eaves],
        [-0.79, deck + this.h * 0.9],
        [-0.45, this.top],
      ];
      const round = [...pts, ...pts.map(([k, y]): V2 => [-k, y]).reverse()];
      for (let j = 1; j < round.length; j++)
        this.beam("plaster", arc(round[j - 1]), arc(round[j]), 0.22, this.wall);
    }
    // A line of light along both sides, and one underneath.
    for (const s of [-1, 1]) {
      const out: P3 = [across[0] * s, 0, across[1] * s];
      const line = (x: number): P3 => at(on(x, mid + half * s), deck - 0.05);
      this.tube([line(x0), line(x1)], [out, out], s < 0 ? this.accent : this.second, false);
    }
    this.storeys.push({ y: deck, h: this.h * 0.86, ring: tube(0.88), reach: half * 0.1 });
    if (this.b.floors < 2) return this.plinth(tube(0.7));
    // The legs, which lean into the tube in a wide curve.
    const under = deck - slab + 0.1;
    const drop = Math.min(under * 0.55, long * 0.22, 9);
    const span = Math.min(long * 0.4, drop * 1.8);
    const wide = half * 0.62;
    const thick = Math.min(1.8, long * 0.12);
    for (const [end, dir] of [
      [x0, 1],
      [x1, -1],
    ]) {
      // From the foot, up the inside, along the curve, and down the outside.
      const curve: V2[] = [[thick, -PLINTH / 2]];
      for (let i = 0; i <= 6; i++) {
        const t = (i / 6) * (Math.PI / 2);
        curve.push([thick + (span - thick) * (1 - Math.cos(t)), under - drop * (1 - Math.sin(t))]);
      }
      const shape: V2[] = [...curve, [0, under], [0, -PLINTH / 2]];
      const spot = (v: V2, s: number) => at(on(end + dir * v[0], mid + wide * s), v[1]);
      for (const s of [-1, 1])
        for (const t of triangulate([shape], () => 0))
          this.m.facing(
            "plaster",
            [across[0] * s, 0, across[1] * s],
            spot(t.a, s),
            spot(t.b, s),
            spot(t.c, s),
            [t.a[0] / 4, t.a[1] / 4],
            [t.b[0] / 4, t.b[1] / 4],
            [t.c[0] / 4, t.c[1] / 4],
            this.wall,
          );
      shape.forEach((a, i) => {
        const b = shape[(i + 1) % shape.length];
        // Outwards from the leg: down and towards the middle for the curve.
        const inner = i < curve.length - 1;
        const face: P3 = inner
          ? [along[0] * dir * (b[1] - a[1]), a[0] - b[0], along[1] * dir * (b[1] - a[1])]
          : i === curve.length - 1
            ? [0, 1, 0]
            : [-along[0] * dir, 0, -along[1] * dir];
        if (i === shape.length - 1) return;
        const [A, B, C, D] = [spot(a, -1), spot(b, -1), spot(b, 1), spot(a, 1)];
        this.m.facing("plaster", face, A, B, C, [0, 0], [0, 1], [1, 1], this.wall);
        this.m.facing("plaster", face, A, C, D, [0, 0], [1, 1], [1, 0], this.wall);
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
    if (!["futuristic", "retrofuture", "cyberpunk", "spaceage", "neonoir"].includes(style)) return;
    this.shells.forEach(({ slices, round }, k) => {
      const [low, high] = [slices[0].y, slices[slices.length - 1].y];
      const size = {
        futuristic: 0.45,
        retrofuture: 0.9,
        cyberpunk: 0.28,
        spaceage: 0.55,
        neonoir: 0.5,
      }[style as "cyberpunk"];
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
          if (style === "cyberpunk") this.spillAt(slices, i);
        });
      // Bands around it.
      const line = (y: number, high: number, out: number, key: string, color: P3) =>
        this.band(ringAt(slices, y), y, high, out, key, color);
      if (high - low < 1) return;
      if (style === "spaceage") line(high - 0.45, 0.5, 0.14, "plaster", this.accent);
      // Those with neon of their own need no more at the top of each part.
      else if (!LIT_FORMS.includes(this.b.form)) line(high - 0.3, 0.3, 0.14, "neon", this.accent);
      if (style === "neonoir") {
        // A ledge at every floor.
        const n = Math.round((high - low) / this.h);
        const step = ((high - low) / n) * Math.ceil(n / 24);
        for (let y = low + step; y < high - 1; y += step) line(y, 0.3, 0.26, "plaster", this.wall);
      }
      if (style === "retrofuture")
        for (let y = low + this.h * 3; y < high - this.h; y += this.h * 3)
          line(y, 0.7, 0.35, "plaster", this.roofing);
      if (style === "futuristic")
        for (let y = low + this.h * 5; y < high - this.h; y += this.h * 5)
          line(y, 0.22, 0.12, "neon", this.accent);
    });
    if (style === "cyberpunk") this.signs();
  }

  /** Small lit signs over the shops. */
  private boards(ring: Ring, high: number) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const long = dist(p, q);
      const key = i * 5 + this.b.floors;
      if (long < 2.4 || noise(key) < 0.35) return;
      const [out, along] = [perp(norm(sub(p, q))), norm(sub(q, p))];
      const w = Math.min(long * 0.8, 2.2 + noise(key + 1) * 2.4);
      const a = add(add(p, along, (long - w) * noise(key + 2)), out, 0.3);
      const b = add(a, along, w);
      const [y0, y1] = [high - 1.35, high - 0.45];
      const color = noise(key + 3) > 0.5 ? this.accent : this.second;
      const face: P3 = [out[0], 0, out[1]];
      // The board's texture is tall, so it lies on its side.
      const [A, B, C, D] = [at(a, y0), at(b, y0), at(b, y1), at(a, y1)];
      this.m.facing("neon-sign", face, A, B, C, [0, 0], [0, 1], [1, 1], color);
      this.m.facing("neon-sign", face, A, C, D, [0, 0], [1, 1], [1, 0], color);
      const back = (t: V2) => add(t, out, -0.3);
      this.quad("plaster", back(a), a, y0, y1, [0, 0], [1, 1], GREY, -1);
      this.quad("plaster", b, back(b), y0, y1, [0, 0], [1, 1], GREY, -1);
      for (const [y, up] of [
        [y0, -1],
        [y1, 1],
      ]) {
        const [e, f, g, h] = [at(a, y), at(b, y), at(back(b), y), at(back(a), y)];
        this.m.facing("plaster", [0, up, 0], e, f, g, [0, 0], [1, 0], [1, 1], GREY);
        this.m.facing("plaster", [0, up, 0], e, g, h, [0, 0], [1, 1], [0, 1], GREY);
      }
    });
  }

  /** The extra neon that was chosen for the building: rings, arches or both. */
  private tubing() {
    const { neon, form } = this.b;
    if (!neon || neon === "usual" || neon === "none") return;
    for (const { slices, round } of this.shells) {
      const [low, high] = [slices[0].y, slices[slices.length - 1].y];
      if (neon !== "arches")
        for (let y = low + this.h * 2.5; y < high - 1; y += this.h * 3)
          this.band(ringAt(slices, y), y, 0.2, this.proud, "neon", this.second);
      if (neon === "rings" || high - low < 5) continue;
      // Pods hide the wall behind them, and capsules have arches already.
      if (form === "pods" || (form === "capsule" && round)) continue;
      const sides: [number, number][] = round
        ? this.panels(slices[0].ring).map((p) => [p[0], p[0] + 3])
        : slices[0].ring.map((_, i) => [i + 0.1, i + 0.9]);
      sides.forEach(([a, b], i) =>
        this.arch(slices, a, b, low + 0.8, high - 1, i % 2 ? this.second : this.accent),
      );
    }
  }

  /**
   * A tube in the shape of a rounded window on a wall. `from` and `to` count
   * the corners of the ring, with parts of a side as fractions.
   */
  private arch(slices: Slice[], from: number, to: number, y0: number, y1: number, color: P3) {
    const n = slices[0].ring.length;
    const spot = (s: number, y: number): V2 => {
      const r = ringAt(slices, y);
      const i = Math.min(Math.floor(s), Math.ceil(to) - 1);
      return lerp2(r[i % n], r[(i + 1) % n], s - i);
    };
    // How far along the wall each corner is, since sides differ in length.
    const mid = (y0 + y1) / 2;
    const marks = [from];
    for (let i = Math.floor(from) + 1; i < to; i++) marks.push(i);
    marks.push(to);
    const far = [0];
    for (let i = 1; i < marks.length; i++)
      far.push(far[i - 1] + dist(spot(marks[i - 1], mid), spot(marks[i], mid)));
    const width = far[far.length - 1];
    const high = y1 - y0;
    if (width < 2.5 || high < 3) return;
    const sAt = (d: number) => {
      const i = clamp(
        far.findIndex((f) => f >= d),
        1,
        far.length - 1,
      );
      return lerp(marks[i - 1], marks[i], (d - far[i - 1]) / (far[i] - far[i - 1] || 1));
    };
    const top = Math.min(width / 2, high * 0.4, 4);
    const foot = Math.min(top, 1.6);
    const path: V2[] = [];
    const corner = (x: number, y: number, r: number, turn: number) => {
      for (let i = 0; i <= 5; i++) {
        const a = turn + (i / 5) * (Math.PI / 2);
        path.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
    };
    corner(width - foot, y0 + foot, foot, -Math.PI / 2);
    corner(width - top, y1 - top, top, 0);
    corner(top, y1 - top, top, Math.PI / 2);
    corner(foot, y0 + foot, foot, Math.PI);
    // Long straight pieces follow the wall, which may bend.
    const [pts, outs]: [P3[], P3[]] = [[], []];
    path.forEach(([x, y], i) => {
      const [u, v] = path[(i + 1) % path.length];
      const steps = Math.ceil(Math.max(Math.abs(u - x) / 1.2, (Math.abs(v - y) / high) * 8, 0.01));
      for (let k = 0; k < steps; k++) {
        const [d, h] = [lerp(x, u, k / steps), lerp(y, v, k / steps)];
        const e = Math.min(0.4, width / 4);
        const a = spot(sAt(clamp(d - e, 0, width)), h);
        const b = spot(sAt(clamp(d + e, 0, width)), h);
        const out = perp(norm(sub(a, b)));
        pts.push(at(add(spot(sAt(d), h), out, this.proud), h));
        outs.push([out[0], 0, out[1]]);
      }
    });
    this.tube(pts, outs, color, true);
  }

  /** A neon tube through the points, and its shine on the wall behind it. */
  private tube(pts: P3[], outs: P3[], color: P3, closed: boolean) {
    const n = pts.length;
    const sides = pts.map((_, i): P3 => {
      const [a, b] = closed
        ? [pts[(i + n - 1) % n], pts[(i + 1) % n]]
        : [pts[Math.max(0, i - 1)], pts[Math.min(n - 1, i + 1)]];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const o = outs[i];
      const s = [d[1] * o[2] - d[2] * o[1], d[2] * o[0] - d[0] * o[2], d[0] * o[1] - d[1] * o[0]];
      const l = Math.hypot(...s) || 1;
      return [s[0] / l, s[1] / l, s[2] / l];
    });
    const edge = (i: number, k: number): P3 => {
      const [p, s, o] = [pts[i], sides[i], outs[i]];
      return [0, 1, 2].map((j) => p[j] + s[j] * k * SPILL - o[j] * 0.1) as P3;
    };
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      this.beam("neon", pts[i], pts[j], 0.2, color);
      const [a, b, c, d] = [edge(i, -1), edge(j, -1), edge(j, 1), edge(i, 1)];
      this.m.facing("glow", outs[i], a, b, c, [0, 0], [1, 0], [1, 1], color);
      this.m.facing("glow", outs[i], a, c, d, [0, 0], [1, 1], [0, 1], color);
    }
  }

  /** The shine of a neon rib at a corner, on the walls at both sides of it. */
  private spillAt(slices: Slice[], i: number) {
    for (let j = 1; j < slices.length; j++) {
      const [low, high] = [slices[j - 1], slices[j]];
      const n = low.ring.length;
      for (const next of [(i + 1) % n, (i + n - 1) % n]) {
        const near = (s: Slice, d: number): P3 => {
          const along = norm(sub(s.ring[next], s.ring[i]));
          const out = norm(sub(s.ring[i], this.c));
          return at(add(add(s.ring[i], out, 0.08), along, d), s.y);
        };
        const wall = norm(sub(low.ring[next], low.ring[i]));
        const side = next === (i + 1) % n ? perp([-wall[0], -wall[1]]) : perp(wall);
        const [a, b, c, d] = [near(low, 0), near(low, SPILL), near(high, SPILL), near(high, 0)];
        const out: P3 = [side[0], 0, side[1]];
        this.m.facing("glow", out, a, b, c, [0, 0.5], [0, 1], [1, 1], this.accent);
        this.m.facing("glow", out, a, c, d, [0, 0.5], [1, 1], [1, 0.5], this.accent);
      }
    }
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
      const color = i % 2 ? this.accent : this.second;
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
    if (this.b.style === "neonoir") this.boards(ring, high);
    return high;
  }
  private plinth(ring: Ring) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      this.quad("plinth", p, q, -PLINTH, 0, [dist(p, q) / 4, 0], [0, PLINTH / 4], GREY);
    });
  }

  /** A wall with windows, which also gets the style's trim. */
  private shell(slices: Slice[], round = false, bare?: (side: number) => boolean) {
    const [low, high] = [slices[0].y, slices[slices.length - 1].y];
    const floors = Math.max(1, Math.round((high - low) / this.h));
    this.loft(
      this.facade,
      slices,
      this.wall,
      (y) => ((y - low) / (high - low)) * floors,
      round,
      bare,
    );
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
   * or, on round walls, as many as fit around it. `bare` sides have no windows.
   */
  private loft(
    key: string,
    slices: Slice[],
    color: P3,
    floorOf?: (y: number) => number,
    round = true,
    bare?: (side: number) => boolean,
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
      const wall = bare?.(i) ? "plaster" : key;
      for (let k = 1; k < slices.length; k++) {
        const [a, b] = [slices[k - 1], slices[k]];
        const v = (y: number) => (floorOf ? floorOf(y) * scale : y / 4);
        const [p0, q0] = [at(a.ring[i], a.y), at(a.ring[j], a.y)];
        const [p1, q1] = [at(b.ring[i], b.y), at(b.ring[j], b.y)];
        const [va, vb] = [v(a.y), v(b.y)];
        this.m.tri(wall, p0, q1, q0, [ua, va], [ub, vb], [ub, va], color);
        this.m.tri(wall, p0, p1, q1, [ua, va], [ua, vb], [ub, vb], color);
      }
    }
  }

  /** A belt around the ring, centred on y. */
  private band(ring: Ring, y: number, high: number, out: number, key: string, color: P3) {
    if (key === "neon") {
      const near = outset(ring, this.proud - 0.1);
      near.forEach((p, i) => {
        const q = near[(i + 1) % near.length];
        this.quad("glow", p, q, y - SPILL, y + SPILL, [0, 0], [1, 1], color);
      });
    }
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
