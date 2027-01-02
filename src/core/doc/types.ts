import { DEFAULT_TIME } from "../sky/calendar";
import type { WeatherChoice } from "../sky/weather";
// The town document: everything that is saved, loaded, undone and exported.
// Plain JSON, no three.js. Lengths are meters, angles radians, y is up.

export type V2 = [x: number, z: number];

export type RoadType = "street" | "avenue" | "alley" | "road" | "highway";
export type BridgeStyle = "beam" | "arch" | "suspension";

/**
 * A street corner, bend or end. `y` is the height of the asphalt and `g` the
 * height of the ground next to it. They are equal on the ground, `y > g` makes
 * the street a skyroad and `y < g` puts it in a cutting or a tunnel.
 */
export type RoadNode = { id: string; x: number; z: number; y: number; g: number };
export type RoadEdge = {
  id: string;
  a: string;
  b: string;
  type: RoadType;
  bridge?: BridgeStyle;
};

export type Surface = "grass" | "paving" | "parking" | "sand" | "dirt" | "water";
/** What fills the enclosure around the point (x, z), and how far it is lifted. */
export type Fill = { id: string; x: number; z: number; surface: Surface; lift: number };

export type WalkSurface = "paving" | "gravel" | "planks";
export type Walk = { id: string; points: V2[]; width: number; surface: WalkSurface };

export type Water = {
  id: string;
  kind: "area" | "river";
  points: V2[];
  /** River width; unused for areas. */
  width: number;
  /** How far the surface sits below the lowest bank. */
  drop: number;
};

export type JettyStairs = "none" | "end" | "left" | "right";
/** A bathing jetty: a deck on posts, with ways down into the water. */
export type Jetty = {
  id: string;
  points: V2[];
  width: number;
  /** Deck above the water's surface. */
  height: number;
  ladders: number;
  /** Where the stairs go down, seen from the shore. */
  stairs: JettyStairs;
};

export type PropValue = string | number | boolean;
export type Transform = {
  x: number;
  /** Height above the ground under the object. */
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
};

type ObjectBase = Transform & {
  id: string;
  /** Custom id: the node's name in the exported .glb. */
  name: string;
  /** Custom properties: glTF extras in the exported .glb. */
  props: Record<string, PropValue>;
};

export const BUILDING_STYLES = [
  "brick",
  "plaster",
  "office",
  "glass",
  "warehouse",
  "house",
  "futuristic",
  "retrofuture",
  "cyberpunk",
  "spaceage",
  "neonoir",
] as const;
export type BuildingStyle = (typeof BUILDING_STYLES)[number];
/** What rises from the outline: straight walls, or something from the future. */
export const BUILDING_FORMS = [
  "block",
  "steps",
  "taper",
  "twist",
  "pods",
  "dome",
  "saucer",
  "rocket",
  "capsule",
  "discs",
  "lookout",
  "skybridge",
] as const;
export type BuildingForm = (typeof BUILDING_FORMS)[number];
/** Neon besides what comes with the style and the form, or none at all. */
export const NEON_LIGHTS = ["usual", "none", "rings", "arches", "full"] as const;
export type NeonLights = (typeof NEON_LIGHTS)[number];
export const ROOF_TYPES = ["flat", "gable", "hip", "dome", "spire"] as const;
export type RoofType = (typeof ROOF_TYPES)[number];

// ---------- inside a building ----------
// Everything below is in the building's own space: x and z around its origin,
// before it is turned. `level` counts floors from 0 at street level; basements
// are -1, -2 and so on.

export const FLOORINGS = [
  "parquet",
  "boards",
  "tiles",
  "checker",
  "carpet",
  "marble",
  "concrete",
] as const;
export type Flooring = (typeof FLOORINGS)[number];
export const WALLPAPERS = ["plain", "stripes", "panel", "tiles", "bricks", "wood"] as const;
export type Wallpaper = (typeof WALLPAPERS)[number];
export type Finish = {
  floor: Flooring;
  floorColor: string;
  paper: Wallpaper;
  paperColor: string;
};
/** A room brings its own walls. Where rooms overlap, the later one wins. */
export type Room = { id: string; level: number; points: V2[] } & Finish;
export type InnerWall = { id: string; level: number; points: V2[] };

export const OPENING_KINDS = [
  "door",
  "double",
  "glassdoor",
  "arch",
  "window",
  "wide",
  "tall",
] as const;
export type OpeningKind = (typeof OPENING_KINDS)[number];
/** A hole in whichever wall stands at (x, z). Its front is +x at ry = 0. */
export type Opening = {
  id: string;
  level: number;
  x: number;
  z: number;
  ry: number;
  kind: OpeningKind;
  width: number;
  color: string;
};

export const STAIR_KINDS = ["straight", "turn", "spiral"] as const;
export type StairKind = (typeof STAIR_KINDS)[number];
/** Stairs from `level` to the floor above. They start at -x. */
export type Stairs = {
  id: string;
  level: number;
  x: number;
  z: number;
  ry: number;
  kind: StairKind;
  color: string;
};
/** An elevator between two floors. Its doors are at +x. */
export type Lift = {
  id: string;
  from: number;
  to: number;
  x: number;
  z: number;
  ry: number;
  color: string;
};
/** A swimming pool in a floor. Its basin hangs down into the floor below, or the ground. */
export type Pool = { id: string; level: number; points: V2[]; depth: number; color: string };
/** Where this many floors above `level` are left out, for a high hall. */
export type Hall = { id: string; level: number; points: V2[]; floors: number };
/** Furniture; `y` is its height above the floor. */
export type Item = {
  id: string;
  level: number;
  kind: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  color: string;
};
export const POSTER_DESIGNS = [
  "text",
  "neon",
  "exit",
  "arrow",
  "film",
  "sunset",
  "mountain",
  "abstract",
  "portrait",
  "map",
  "picture",
] as const;
export type PosterDesign = (typeof POSTER_DESIGNS)[number];
/** Something flat on a wall, inside or on the facade. `y` is the height of its middle. */
export type Poster = {
  id: string;
  level: number;
  x: number;
  y: number;
  z: number;
  ry: number;
  w: number;
  h: number;
  design: PosterDesign;
  text: string;
  color: string;
  ink: string;
  /** For "picture": a small image as a data: URL. */
  image?: string;
};

export type Interior = {
  /** Floor and walls outside any room, by level. */
  base: Record<string, Finish>;
  rooms: Room[];
  walls: InnerWall[];
  openings: Opening[];
  stairs: Stairs[];
  lifts: Lift[];
  pools: Pool[];
  halls: Hall[];
  items: Item[];
  posters: Poster[];
};
export const PART_LISTS = [
  "rooms",
  "walls",
  "openings",
  "stairs",
  "lifts",
  "pools",
  "halls",
  "items",
  "posters",
] as const;
export type PartList = (typeof PART_LISTS)[number];
export type PartOf = { [K in PartList]: Interior[K][number] };

export type Building = ObjectBase & {
  type: "building";
  style: BuildingStyle;
  form: BuildingForm;
  floors: number;
  roof: RoofType;
  /** Floors below the street; one if it isn't set. They show once the inside is modelled. */
  basements?: number;
  shop: boolean;
  color: string;
  roofColor: string;
  /** Neon and trim; the everyday styles have none. */
  accent: string;
  /** A second light colour. One that goes with the first if it is missing or empty. */
  accent2?: string;
  neon?: NeonLights;
  /** Outline around the object's origin, before rotation. */
  footprint: V2[];
  /** Rooms, stairs and furniture, once someone has modelled the inside. */
  interior?: Interior;
};
export type Scenery = ObjectBase & { type: "scenery"; kind: string };
export type ShapeKind =
  "box" | "cylinder" | "cone" | "sphere" | "wedge" | "stairs" | "plane" | "pipe";
export type Shape = ObjectBase & { type: "shape"; shape: ShapeKind; color: string };
export type Empty = ObjectBase & { type: "empty" };
/** Exported as "<name>-spawn". */
export type Spawn = ObjectBase & { type: "spawn"; spawn: "player" | "car" };
export type Model = ObjectBase & {
  type: "model";
  asset: string;
  /** Colour of its materials whose names end in "-neon". Their own if it isn't set. */
  neon?: string;
};
export type TownObject = Building | Scenery | Shape | Empty | Spawn | Model;
/** An object without its internal id, as tools hand it to addObject(). */
export type NewObject = TownObject extends infer T
  ? T extends TownObject
    ? Omit<T, "id">
    : never
  : never;

/** An imported .glb. The bytes live beside the document (lib/assets.ts). */
export type Asset = { id: string; name: string };

export type TownSettings = {
  /** Date and time on the town's clock, such as "2027-06-21T14:00:00". See core/sky/calendar.ts. */
  time: string;
  /** How much faster than real time the clock runs. 0 stops it. */
  clockSpeed: number;
  weather: WeatherChoice;
  traffic: number;
  driveSide: "right" | "left";
};

export type TownDoc = {
  format: "town-builder";
  version: 1;
  name: string;
  nodes: Record<string, RoadNode>;
  edges: Record<string, RoadEdge>;
  /** Sculpted ground heights, keyed "i,j" on the TERRAIN_STEP grid. */
  terrain: Record<string, number>;
  fills: Fill[];
  walks: Walk[];
  waters: Water[];
  jetties: Jetty[];
  /**
   * null for a town on dry land. Otherwise the town is open water, and these
   * polygons ([outline, ...holes]) are the land drawn in it.
   */
  land: V2[][][] | null;
  objects: TownObject[];
  assets: Asset[];
  settings: TownSettings;
};

export const TERRAIN_STEP = 8;
/** Height of the open water around drawn land. Land starts at 0. */
export const SEA_LEVEL = -1;
/** Height of the sidewalk above the asphalt. */
export const CURB = 0.18;
/** Headroom in tunnels. */
export const TUNNEL_H = 5;
/** Deeper than this a street is a covered tunnel, shallower an open cutting. */
export const PORTAL_DEPTH = 5.2;
/** Above / below the ground by more than this a street leaves the ground. */
export const GROUND_TOLERANCE = 0.5;

export type RoadSpec = {
  label: string;
  /** Half the asphalt width. */
  half: number;
  sidewalk: number;
  /** Lanes per direction. */
  lanes: number;
  /** AI traffic speed, m/s. */
  speed: number;
};

export const ROAD_TYPES: Record<RoadType, RoadSpec> = {
  street: { label: "Street", half: 3.6, sidewalk: 2.6, lanes: 1, speed: 10 },
  avenue: { label: "Avenue", half: 7, sidewalk: 3.4, lanes: 2, speed: 13 },
  alley: { label: "Alley", half: 2.8, sidewalk: 1.4, lanes: 1, speed: 6 },
  road: { label: "Road, no sidewalk", half: 3.8, sidewalk: 0, lanes: 1, speed: 13 },
  highway: { label: "Highway", half: 7.4, sidewalk: 0, lanes: 2, speed: 20 },
};

export const emptyTown = (name = "New town"): TownDoc => ({
  format: "town-builder",
  version: 1,
  name,
  nodes: {},
  edges: {},
  terrain: {},
  fills: [],
  walks: [],
  waters: [],
  jetties: [],
  land: null,
  objects: [],
  assets: [],
  settings: {
    time: DEFAULT_TIME,
    clockSpeed: 0,
    weather: "fair",
    traffic: 12,
    driveSide: "right",
  },
});

/** An empty town that is all water, to draw land in. */
export const waterTown = (name?: string): TownDoc => ({ ...emptyTown(name), land: [] });

export const IDENTITY: Transform = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
