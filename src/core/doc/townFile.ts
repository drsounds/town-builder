import {
  BUILDING_FORMS,
  BUILDING_STYLES,
  emptyTown,
  FLOORINGS,
  NEON_LIGHTS,
  OPENING_KINDS,
  POSTER_DESIGNS,
  STAIR_KINDS,
  WALLPAPERS,
  ROAD_TYPES,
  ROOF_TYPES,
  type Building,
  type Finish,
  type Interior,
  type PropValue,
  type RoadEdge,
  type RoadNode,
  type TownDoc,
  type TownObject,
  type V2,
} from "./types";
import { DAY, DEFAULT_TIME, HOUR, MINUTE, parseTime, startOfDay, writeTime } from "../sky/calendar";
import { liftTurn } from "../geometry/interior";
import { MOST_BASEMENTS } from "../geometry/buildings";
import { WEATHER_CHOICES } from "../sky/weather";

// Reading and writing town files. A file may come from anywhere, so everything
// in it is checked; parts that make no sense are left out.

/** A saved town: the document plus the imported .glb files as base64. */
export type TownFile = TownDoc & { assetData?: Record<string, string> };

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isObject) : []);
const num = (v: unknown, fallback = 0, lo = -1e5, hi = 1e5) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const text = (v: unknown, fallback = "") => (typeof v === "string" ? v.slice(0, 200) : fallback);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const color = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
/** Files from before there were dates only have an hour. */
const readTime = (s: Loose): string => {
  if (typeof s.time === "string" && parseTime(s.time) !== null) return s.time;
  const day = startOfDay(parseTime(DEFAULT_TIME)!);
  return writeTime(day + Math.min(DAY - MINUTE, num(s.timeOfDay, 14, 0, 24) * HOUR));
};
const points = (v: unknown): V2[] =>
  Array.isArray(v)
    ? v
        .filter((p) => Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every(Number.isFinite))
        .map((p): V2 => [num(p[0]), num(p[1])])
    : [];
// Ids become object keys, and "__proto__" must not.
const ident = (v: unknown) =>
  typeof v === "string" && /^[\w-]{1,80}$/.test(v) && v !== "__proto__" ? v : null;

const props = (v: unknown) => {
  const out: Record<string, PropValue> = {};
  if (isObject(v))
    for (const [k, p] of Object.entries(v))
      if (k !== "__proto__" && ["string", "number", "boolean"].includes(typeof p))
        out[k] = p as PropValue;
  return out;
};

const readFinish = (f: Loose): Finish => ({
  floor: oneOf(f.floor, FLOORINGS, "concrete"),
  floorColor: color(f.floorColor, "#c9c5bc"),
  paper: oneOf(f.paper, WALLPAPERS, "plain"),
  paperColor: color(f.paperColor, "#ece7dc"),
});

const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const readInterior = (raw: Loose): Interior => {
  const level = (v: unknown, fallback = 0) => Math.round(num(v, fallback, -MOST_BASEMENTS, 80));
  const parts = <T>(v: unknown, read: (o: Loose, id: string) => T | null): T[] =>
    list(v)
      .map((o) => {
        const id = ident(o.id);
        return id ? read(o, id) : null;
      })
      .filter((o) => o !== null);
  const spot = (o: Loose) => ({ x: num(o.x), z: num(o.z), ry: num(o.ry) });
  const base: Interior["base"] = {};
  if (isObject(raw.base))
    for (const [k, f] of Object.entries(raw.base))
      if (/^(\d{1,2}|-[1-9])$/.test(k) && isObject(f)) base[k] = readFinish(f);
  return {
    base,
    rooms: parts(raw.rooms, (o, id) => {
      const p = points(o.points);
      return p.length > 2 ? { id, level: level(o.level), points: p, ...readFinish(o) } : null;
    }),
    walls: parts(raw.walls, (o, id) => {
      const p = points(o.points);
      return p.length > 1 ? { id, level: level(o.level), points: p.slice(0, 2) } : null;
    }),
    openings: parts(raw.openings, (o, id) => ({
      id,
      level: level(o.level),
      ...spot(o),
      kind: oneOf(o.kind, OPENING_KINDS, "door"),
      width: num(o.width, 1, 0.5, 12),
      color: color(o.color, "#f2efe6"),
    })),
    stairs: parts(raw.stairs, (o, id) => ({
      id,
      level: level(o.level),
      ...spot(o),
      kind: oneOf(o.kind, STAIR_KINDS, "straight"),
      color: color(o.color, "#a87b4f"),
    })),
    lifts: parts(raw.lifts, (o, id) => {
      const from = level(o.from);
      return {
        id,
        from,
        to: Math.max(from, level(o.to, 1)),
        ...spot(o),
        color: color(o.color, "#b98a54"),
      };
    }),
    pools: parts(raw.pools, (o, id) => {
      const p = points(o.points);
      if (p.length < 3) return null;
      const depth = num(o.depth, 1.6, 0.5, 20);
      return { id, level: level(o.level), points: p, depth, color: color(o.color, "#8fd3e0") };
    }),
    halls: parts(raw.halls, (o, id) => {
      const p = points(o.points);
      const floors = Math.round(num(o.floors, 1, 1, 80));
      return p.length > 2 ? { id, level: level(o.level), points: p, floors } : null;
    }),
    items: parts(raw.items, (o, id) => ({
      id,
      level: level(o.level),
      kind: text(o.kind, "chair"),
      ...spot(o),
      y: num(o.y, 0, -20, 20),
      color: color(o.color, "#9a6a3c"),
    })),
    posters: parts(raw.posters, (o, id) => ({
      id,
      level: level(o.level),
      ...spot(o),
      y: num(o.y, 1.6, -5, 20),
      w: num(o.w, 0.7, 0.1, 20),
      h: num(o.h, 1, 0.1, 20),
      design: oneOf(o.design, POSTER_DESIGNS, "text"),
      text: text(o.text),
      color: color(o.color, "#2c5b93"),
      ink: color(o.ink, "#ffffff"),
      ...(typeof o.image === "string" && o.image.length < 300_000 && IMAGE.test(o.image)
        ? { image: o.image }
        : {}),
    })),
  };
};

const readObject = (o: Loose): TownObject | null => {
  const id = ident(o.id);
  if (!id) return null;
  const size = (v: unknown) => num(v, 1, 0.001, 1000);
  const base = {
    id,
    name: text(o.name),
    props: props(o.props),
    x: num(o.x),
    y: num(o.y),
    z: num(o.z),
    rx: num(o.rx),
    ry: num(o.ry),
    rz: num(o.rz),
    sx: size(o.sx),
    sy: size(o.sy),
    sz: size(o.sz),
  };
  switch (o.type) {
    case "building": {
      const footprint = points(o.footprint);
      if (footprint.length < 3) return null;
      const b: Building = {
        ...base,
        type: "building",
        style: oneOf(o.style, BUILDING_STYLES, "plaster"),
        form: oneOf(o.form, BUILDING_FORMS, "block"),
        floors: Math.round(num(o.floors, 3, 1, 80)),
        roof: oneOf(o.roof, ROOF_TYPES, "flat"),
        ...(typeof o.basements === "number"
          ? { basements: Math.round(num(o.basements, 1, 0, MOST_BASEMENTS)) }
          : {}),
        shop: o.shop === true,
        color: color(o.color, "#d9c9a8"),
        roofColor: color(o.roofColor, "#6a5a50"),
        accent: color(o.accent, "#35e0ff"),
        ...(o.accent2 ? { accent2: color(o.accent2, "#ff2fa0") } : {}),
        ...(o.neon ? { neon: oneOf(o.neon, NEON_LIGHTS, "usual") } : {}),
        footprint,
        ...(isObject(o.interior) ? { interior: readInterior(o.interior) } : {}),
      };
      // Towns from before elevators turned away from walls may have some nobody can enter.
      for (const l of b.interior?.lifts ?? []) l.ry = liftTurn(b, l);
      return b;
    }
    case "scenery":
      return { ...base, type: "scenery", kind: text(o.kind, "tree") };
    case "shape":
      return {
        ...base,
        type: "shape",
        shape: oneOf(
          o.shape,
          ["box", "cylinder", "cone", "sphere", "wedge", "stairs", "plane", "pipe"],
          "box",
        ),
        color: color(o.color, "#c0a070"),
      };
    case "empty":
      return { ...base, type: "empty" };
    case "spawn":
      return { ...base, type: "spawn", spawn: oneOf(o.spawn, ["player", "car"], "player") };
    case "model": {
      const asset = ident(o.asset);
      if (!asset) return null;
      return {
        ...base,
        type: "model",
        asset,
        ...(o.neon ? { neon: color(o.neon, "#ff2bd6") } : {}),
      };
    }
    default:
      return null;
  }
};

export const readTown = (raw: unknown): { doc: TownDoc; assets: Record<string, string> } => {
  if (!isObject(raw) || raw.format !== "town-builder")
    throw new Error("This file isn't a Town Builder town.");
  if (raw.version !== 1)
    throw new Error("This town was made with a newer version of Town Builder.");
  const doc = emptyTown(text(raw.name, "Town"));
  const nodes: Record<string, RoadNode> = {};
  for (const n of isObject(raw.nodes) ? Object.values(raw.nodes).filter(isObject) : []) {
    const id = ident(n.id);
    if (id) nodes[id] = { id, x: num(n.x), z: num(n.z), y: num(n.y), g: num(n.g, num(n.y)) };
  }
  const edges: Record<string, RoadEdge> = {};
  for (const e of isObject(raw.edges) ? Object.values(raw.edges).filter(isObject) : []) {
    const [id, a, b] = [ident(e.id), ident(e.a), ident(e.b)];
    if (!id || !a || !b || !nodes[a] || !nodes[b] || a === b) continue;
    const type = oneOf(e.type, Object.keys(ROAD_TYPES) as RoadEdge["type"][], "street");
    edges[id] = { id, a, b, type };
    if (e.bridge) edges[id].bridge = oneOf(e.bridge, ["beam", "arch", "suspension"], "beam");
  }
  doc.nodes = nodes;
  doc.edges = edges;
  if (isObject(raw.terrain))
    for (const [k, v] of Object.entries(raw.terrain))
      if (/^-?\d{1,4},-?\d{1,4}$/.test(k)) doc.terrain[k] = num(v);
  const withId = (v: unknown) => list(v).filter((f) => ident(f.id));
  doc.fills = withId(raw.fills).map((f) => ({
    id: f.id as string,
    x: num(f.x),
    z: num(f.z),
    surface: oneOf(f.surface, ["grass", "paving", "parking", "sand", "dirt", "water"], "grass"),
    lift: num(f.lift, 0, -50, 50),
  }));
  doc.walks = withId(raw.walks)
    .map((w) => ({
      id: w.id as string,
      points: points(w.points),
      width: num(w.width, 2, 0.5, 30),
      surface: oneOf(w.surface, ["paving", "gravel", "planks"], "paving"),
    }))
    .filter((w) => w.points.length > 1);
  doc.waters = withId(raw.waters)
    .map((w) => ({
      id: w.id as string,
      kind: oneOf(w.kind, ["area", "river"], "area"),
      points: points(w.points),
      width: num(w.width, 12, 0, 200),
      drop: num(w.drop, 0.6, 0.1, 30),
    }))
    .filter((w) => w.points.length > 1);
  doc.jetties = withId(raw.jetties)
    .map((j) => ({
      id: j.id as string,
      points: points(j.points),
      width: num(j.width, 2.4, 1, 12),
      height: num(j.height, 0.6, 0.2, 3),
      ladders: Math.round(num(j.ladders, 2, 0, 12)),
      stairs: oneOf(j.stairs, ["none", "end", "left", "right"], "none"),
    }))
    .filter((j) => j.points.length > 1);
  if (Array.isArray(raw.land))
    doc.land = raw.land
      .filter(Array.isArray)
      .map((poly) => poly.map(points))
      .filter((poly) => poly[0]?.length > 2)
      .map((poly) => poly.filter((ring) => ring.length > 2));
  doc.objects = list(raw.objects)
    .map(readObject)
    .filter((o) => o !== null);
  doc.assets = withId(raw.assets).map((a) => ({
    id: a.id as string,
    name: text(a.name, "model.glb"),
  }));
  const s = isObject(raw.settings) ? raw.settings : {};
  doc.settings = {
    time: readTime(s),
    clockSpeed: num(s.clockSpeed, 0, 0, 1000),
    weather: oneOf(
      s.weather,
      WEATHER_CHOICES.map(([k]) => k),
      "fair",
    ),
    traffic: Math.round(num(s.traffic, 12, 0, 60)),
    driveSide: oneOf(s.driveSide, ["right", "left"], "right"),
  };
  const assets: Record<string, string> = {};
  if (isObject(raw.assetData))
    for (const a of doc.assets)
      if (typeof raw.assetData[a.id] === "string") assets[a.id] = raw.assetData[a.id] as string;
  return { doc, assets };
};

export const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromBase64 = (s: string) => {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** The JSON part of a .glb, without loading the model. */
export const glbJson = (bytes: Uint8Array): Loose | null => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length < 20 ||
    v.getUint32(0, true) !== 0x46546c67 ||
    v.getUint32(16, true) !== 0x4e4f534a
  )
    return null;
  try {
    const json: unknown = JSON.parse(
      new TextDecoder().decode(bytes.subarray(20, 20 + v.getUint32(12, true))),
    );
    return isObject(json) ? json : null;
  } catch {
    return null;
  }
};

/** The town stored in a .glb that Town Builder exported, or null for any other .glb. */
export const townInGlb = (bytes: Uint8Array): unknown => {
  const json = glbJson(bytes);
  if (!json) return null;
  for (const holder of [...list(json.scenes), ...list(json.nodes)]) {
    const data = isObject(holder.extras) ? holder.extras.townBuilder : undefined;
    if (data !== undefined) return typeof data === "string" ? JSON.parse(data) : data;
  }
  return null;
};
