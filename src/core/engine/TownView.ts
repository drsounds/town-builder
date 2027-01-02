import * as THREE from "three";
import {
  PART_LISTS,
  type Building,
  type Empty,
  type Lift,
  type Model,
  type Shape,
  type Spawn,
  type TownDoc,
  type TownObject,
  type V2,
} from "../doc/types";
import { buildTown, type TownGeometry } from "../geometry/buildTown";
import { boxOf, inMulti, inRing, ringDistance } from "../geometry/poly";
import { cutBoxes, MeshBuilder } from "../geometry/MeshBuilder";
import { basementsOf, floorsOf, outset } from "../geometry/buildings";
import { cutPits, type Pit } from "../geometry/pits";
import {
  floorOf,
  hallsOf,
  innerRing,
  partRing,
  levelMesh,
  facadeMesh,
  wholeBuilding,
} from "../geometry/interior";
import { SCENERY, sceneryMesh, shapeMesh } from "../geometry/objects";
import { floorLight, lightAt, storeyAt } from "../geometry/light";
import { indoorPlaces, lightFloors } from "./indoors";
import { Materials, toGeometry } from "./materials";
import { isNeon, lightNeon, tintNeon } from "./neon";
import { swimmingIn } from "./swimming";

export const placeObject = (node: THREE.Object3D, o: TownObject, ground: number) => {
  node.position.set(o.x, ground + o.y, o.z);
  node.rotation.set(o.rx, o.ry, o.rz, "YXZ");
  node.scale.set(o.sx, o.sy, o.sz);
};

export const spawnName = (name: string) =>
  name.endsWith("-spawn") ? name : `${name || "player"}-spawn`;
export const nodeName = (o: TownObject) =>
  o.type === "spawn" ? spawnName(o.name) : o.name || o.type;

/** An elevator for Walk: from its own space to the world, and its floors. */
export type LiftSpec = {
  matrix: THREE.Matrix4;
  color: string;
  stops: number[];
  /** The building's floor at the first stop. */
  from: number;
};

/** Shows the town document in 3D and rebuilds only what an edit touched. */
export class TownView {
  readonly root = new THREE.Group();
  readonly materials = new Materials();
  town: TownGeometry;
  /** Streets, ground and water. */
  readonly land = new THREE.Group();
  readonly buildings = new THREE.Group();
  readonly scenery = new THREE.Group();
  /** Shapes, nodes, spawn points and imported models: one child each. */
  readonly singles = new THREE.Group();
  readonly nightLights = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      color: "#ffdf9a",
      size: 7,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  /** The floor that is being modelled, instead of its building. */
  readonly inside = new THREE.Group();
  private open: { id: string; level: number; low: boolean } | null = null;
  /** Editor-only parts such as node markers; hidden while playing. */
  showHelpers = true;
  private bare = false;
  private doc: TownDoc | null = null;
  private readonly buildingCache = [new WeakMap<object, MeshBuilder>(), new WeakMap()];
  private readonly kits = new Map<string, THREE.BufferGeometry>();
  private readonly models = new Map<string, THREE.Object3D>();

  constructor() {
    this.root.add(
      this.land,
      this.buildings,
      this.scenery,
      this.singles,
      this.inside,
      this.nightLights,
    );
    this.town = buildTown({
      nodes: {},
      edges: {},
      terrain: {},
      fills: [],
      walks: [],
      waters: [],
      jetties: [],
      objects: [],
    } as unknown as TownDoc);
    const dot = document.createElement("canvas");
    dot.width = dot.height = 32;
    const c = dot.getContext("2d")!;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,.9)");
    g.addColorStop(0.25, "rgba(255,255,255,.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    this.nightLights.material.map = new THREE.CanvasTexture(dot);
    this.nightLights.frustumCulled = false;
  }

  /** What an object stands on at (x, z): jetty, street, ground or the water's surface. */
  groundAt = (x: number, z: number) => {
    const { surface, ground, waters, decks } = this.town;
    const deck = decks.at(x, z);
    if (deck !== null) return deck;
    const y = surface.at(x, z);
    if (waters.length && (y === null || ground.at(x, z) !== null)) {
      const w = waters.find(
        (b) =>
          x > b.box.x0 && x < b.box.x1 && z > b.box.z0 && z < b.box.z1 && inMulti([x, z], b.poly),
      );
      if (w) return w.y;
    }
    return y ?? 0;
  };

  /** The node graph of an imported .glb, once it is loaded. */
  setModel(asset: string, scene: THREE.Object3D) {
    lightNeon(asset, scene);
    this.models.set(asset, scene);
    if (this.doc) this.update(this.doc, true);
  }
  hasModel = (asset: string) => this.models.has(asset);

  update(doc: TownDoc, force = false) {
    const old = this.doc;
    this.doc = doc;
    const land =
      !old ||
      (["nodes", "edges", "terrain", "fills", "walks", "waters", "jetties", "land"] as const).some(
        (k) => old[k] !== doc[k],
      );
    if (land) this.town = buildTown(doc);
    const pits = this.pits(doc);
    const dug = JSON.stringify(pits);
    if (land || dug !== this.dug) {
      this.dug = dug;
      this.landMesh = cutPits(this.town.mesh, pits);
      clear(this.land);
      for (const [key, part] of this.landMesh.parts) {
        const mesh = new THREE.Mesh(toGeometry(part), this.materials.get(key));
        mesh.name = `town-${key}`;
        mesh.receiveShadow = true;
        mesh.castShadow = !["water", "land", "grass", "bed"].includes(key);
        if (key === "water") mesh.renderOrder = 1;
        this.land.add(mesh);
      }
    }
    if (force || land || old.objects !== doc.objects) this.updateObjects(doc);
  }

  /** Streets and ground, without what the basements and pools take out of it. */
  landMesh = new MeshBuilder();
  private dug = "";
  private pits(doc: TownDoc): Pit[] {
    const node = new THREE.Object3D();
    const v = new THREE.Vector3();
    return doc.objects.flatMap((b): Pit[] => {
      const open = this.open?.id === b.id && this.open.level < 0;
      if (b.type !== "building" || (!b.interior && !open)) return [];
      // One that stands on a roof leaves the ground alone.
      if (Math.abs(b.y) > 0.6) return [];
      const ground = this.groundAt(b.x, b.z);
      placeObject(node, b, ground);
      node.updateMatrix();
      const rings = basementsOf(b)
        ? [outset(floorsOf(b)[0]!.ring, -0.04)]
        : (b.interior?.pools ?? [])
            .filter((p) => p.level === 0 && floorsOf(b)[0])
            .map((p) => p.points);
      return rings.map((ring) => ({
        y: ground,
        ring: ring.map((p): V2 => {
          v.set(p[0], 0, p[1]).applyMatrix4(node.matrix);
          return [v.x, v.z];
        }),
      }));
    });
  }

  /** The pools inside the buildings, and the ladders there, for Walk. */
  swimming() {
    return swimmingIn(
      (this.doc?.objects ?? [])
        .filter((b): b is Building => b.type === "building" && !!b.interior)
        .map((b) => {
          const node = new THREE.Object3D();
          placeObject(node, b, this.groundAt(b.x, b.z));
          node.updateMatrix();
          return { b, matrix: node.matrix };
        }),
    );
  }

  /** With `cabs`, elevators have cabins and doors, which Walk moves by itself. */
  buildingGeometry(b: Building, cabs = true): MeshBuilder {
    const cache = this.buildingCache[cabs ? 1 : 0];
    let m = cache.get(b);
    if (!m) cache.set(b, (m = wholeBuilding(b, cabs)));
    return m;
  }

  /** Opens a building on one floor, or closes it again. */
  setInside(open: { id: string; level: number; low: boolean } | null) {
    this.open = open;
    if (this.doc) this.update(this.doc, true);
  }

  /** The building that is open, unless the town is being played. */
  private opened(doc: TownDoc): Building | null {
    const { open } = this;
    const o = open && this.showHelpers && doc.objects.find((k) => k.id === open.id);
    return o && o.type === "building" ? o : null;
  }

  private updateInside(b: Building | null) {
    clear(this.inside);
    if (!b || !this.open) return;
    const { level, low } = this.open;
    placeObject(this.inside, b, this.groundAt(b.x, b.z));
    const add = (m: MeshBuilder, data: object) => {
      for (const [key, part] of m.parts) {
        const g = toGeometry(part);
        g.setAttribute("indoors", new THREE.BufferAttribute(indoorPlaces(b, part.positions), 3));
        const mesh = new THREE.Mesh(g, this.materials.get(key));
        mesh.castShadow = key !== "glass" && key !== "pool-water" && key !== "glow";
        mesh.receiveShadow = true;
        Object.assign(mesh.userData, data);
        this.inside.add(mesh);
      }
    };
    const s = floorsOf(b)[level];
    if (!s) return;
    // The building's outside up to this floor, and the floor below through the stairwells.
    const above = { x: 0, z: 0, ry: 0, hx: 1e3, hz: 1e3, y0: s.y - 0.02, y1: 1e4 };
    add(cutBoxes(facadeMesh(b), [above]), {});
    // Through high halls you see further down.
    let down = level - 1;
    for (const h of hallsOf(b))
      if (level > h.level && level <= h.level + h.floors) down = Math.min(down, h.level);
    for (let k = down; k < level; k++) {
      if (!floorsOf(b)[k]) continue;
      const below = levelMesh(b, k, { tops: false, low: false });
      add(below.shell, {});
      for (const p of below.parts) add(p.mesh, {});
    }
    const now = levelMesh(b, level, { tops: true, low });
    add(now.shell, { wall: true });
    for (const p of now.parts) add(p.mesh, { part: p.id });
    // The ceiling and the whole walls don't show, but they still keep the sun out.
    for (const part of levelMesh(b, level, { tops: false, low: false }).shell.parts.values()) {
      const mesh = new THREE.Mesh(toGeometry(part), UNSEEN);
      mesh.castShadow = true;
      this.inside.add(mesh);
    }
  }

  /** What is under a ray in the open floor, in the building's own space. */
  pickInside(
    ray: THREE.Raycaster,
  ): { part?: string; point: THREE.Vector3; upright: boolean } | null {
    this.inside.updateMatrixWorld();
    for (const hit of ray.intersectObjects(this.inside.children, false)) {
      const { part, wall } = hit.object.userData as { part?: string; wall?: boolean };
      if (!part && !wall) continue;
      return {
        part,
        point: this.inside.worldToLocal(hit.point.clone()),
        upright: !!wall && Math.abs(hit.face!.normal.y) < 0.3,
      };
    }
    return null;
  }

  /** The elevators of all buildings, for Walk. */
  lifts(): LiftSpec[] {
    return (this.doc?.objects ?? []).flatMap((b) => {
      if (b.type !== "building" || !b.interior?.lifts.length) return [];
      const storeys = floorsOf(b);
      const node = new THREE.Object3D();
      placeObject(node, b, this.groundAt(b.x, b.z));
      node.updateMatrix();
      return b.interior.lifts.map((l) => ({
        matrix: new THREE.Matrix4()
          .makeRotationY(l.ry)
          .setPosition(l.x, 0, l.z)
          .premultiply(node.matrix),
        color: l.color,
        from: l.from,
        stops: Array.from({ length: l.to - l.from + 1 }, (_, i) => storeys[l.from + i])
          .filter((s) => s !== undefined)
          .map(floorOf),
      }));
    });
  }

  private rooms: { b: Building; back: THREE.Matrix4 }[] = [];
  /** The light of the lamps in a room at a point in the town, or null outdoors. */
  lampsAt(p: THREE.Vector3): number[] | null {
    for (const { b, back } of this.rooms) {
      const q = p.clone().applyMatrix4(back);
      const level = storeyAt(b, q.y);
      if (level === null || !inRing([q.x, q.z], floorsOf(b)[level]!.ring)) continue;
      return lightAt(floorLight(b, level)!, [q.x, q.z]).slice(0, 3);
    }
    return null;
  }

  /** Where to start walking inside a building: on a free spot of its floor near a point. */
  startInside(id: string, level: number, near: THREE.Vector3): THREE.Vector3 | null {
    const b = this.doc?.objects.find((k) => k.id === id);
    if (b?.type !== "building") return null;
    const s = floorsOf(b)[level];
    if (!s) return null;
    const node = new THREE.Object3D();
    placeObject(node, b, this.groundAt(b.x, b.z));
    node.updateMatrix();
    const p = near.clone().applyMatrix4(node.matrix.clone().invert());
    const busy = b.interior
      ? PART_LISTS.filter((l) => l !== "rooms" && l !== "posters").flatMap((list) =>
          b
            .interior![list].filter((o) =>
              list === "lifts"
                ? level >= (o as Lift).from && level <= (o as Lift).to
                : (o as { level: number }).level === level ||
                  (list === "stairs" && (o as { level: number }).level === level - 1),
            )
            .map((o) => partRing(b, list, o)),
        )
      : [];
    const room = innerRing(s);
    let best: V2 | null = null;
    let d = Infinity;
    const box = boxOf(room);
    for (let x = box.x0; x <= box.x1; x += 0.5)
      for (let z = box.z0; z <= box.z1; z += 0.5) {
        const q: V2 = [x, z];
        const k = Math.hypot(x - p.x, z - p.z);
        if (k >= d || !inRing(q, room) || ringDistance(q, room) < 0.5) continue;
        if (busy.some((r) => inRing(q, r) || ringDistance(q, r) < 0.45)) continue;
        d = k;
        best = q;
      }
    return best && new THREE.Vector3(best[0], floorOf(s), best[1]).applyMatrix4(node.matrix);
  }

  /** Trees with leaves, or without them. */
  setBare(bare: boolean) {
    if (bare === this.bare) return;
    this.bare = bare;
    for (const mesh of this.scenery.children as THREE.InstancedMesh[])
      if (SCENERY[mesh.userData.kind]?.bare) mesh.geometry = this.kit(mesh.userData.kind, bare);
  }

  kit(kind: string, bare = false) {
    const key = bare && SCENERY[kind]?.bare ? `${kind}-bare` : kind;
    let g = this.kits.get(key);
    if (!g) this.kits.set(key, (g = toGeometry(sceneryMesh(kind, bare).parts.get("kit")!)));
    return g;
  }

  private updateObjects(doc: TownDoc) {
    clear(this.buildings);
    clear(this.scenery);
    clear(this.singles, false);
    const merged = new Map<
      string,
      {
        positions: number[];
        uvs: number[];
        colors: number[];
        indoors: number[];
        owners: [number, string][];
      }
    >();
    const kinds = new Map<string, { ids: string[]; at: THREE.Matrix4[] }>();
    const probe = new THREE.Object3D();
    const v = new THREE.Vector3();
    const lamps: number[] = [];
    const opened = this.opened(doc);
    const furnished = doc.objects.filter(
      (o) => o.type === "building" && !!o.interior,
    ) as Building[];
    lightFloors(opened ? [opened] : furnished);
    this.rooms = furnished.map((b) => {
      placeObject(probe, b, this.groundAt(b.x, b.z));
      probe.updateMatrix();
      return { b, back: probe.matrix.clone().invert() };
    });
    this.updateInside(opened);
    for (const o of doc.objects) {
      placeObject(probe, o, this.groundAt(o.x, o.z));
      probe.updateMatrix();
      if (o.type === "building") {
        // While one is open, the others would only be in the way.
        if (opened) continue;
        for (const [key, part] of this.buildingGeometry(o, this.showHelpers).parts) {
          let m = merged.get(key);
          if (!m)
            merged.set(key, (m = { positions: [], uvs: [], colors: [], indoors: [], owners: [] }));
          for (let i = 0; i < part.positions.length; i += 3) {
            v.set(part.positions[i], part.positions[i + 1], part.positions[i + 2]).applyMatrix4(
              probe.matrix,
            );
            m.positions.push(v.x, v.y, v.z);
          }
          for (const u of part.uvs) m.uvs.push(u);
          for (const c of part.colors) m.colors.push(c);
          for (const i of indoorPlaces(o, part.positions)) m.indoors.push(i);
          m.owners.push([m.positions.length / 9, o.id]);
        }
      } else if (o.type === "scenery") {
        let k = kinds.get(o.kind);
        if (!k) kinds.set(o.kind, (k = { ids: [], at: [] }));
        k.ids.push(o.id);
        k.at.push(probe.matrix.clone());
        if (o.kind === "lamp")
          lamps.push(...v.set(1.6, 5.5, 0).applyMatrix4(probe.matrix).toArray());
      } else {
        const node = this.single(o);
        placeObject(node, o, this.groundAt(o.x, o.z));
        node.userData.townId = o.id;
        this.singles.add(node);
      }
    }
    for (const [key, m] of merged) {
      const g = toGeometry(m);
      g.setAttribute("indoors", new THREE.Float32BufferAttribute(m.indoors, 3));
      const mesh = new THREE.Mesh(g, this.materials.get(key));
      mesh.name = key;
      mesh.userData.owners = m.owners;
      mesh.castShadow = key !== "glass" && key !== "pool-water" && key !== "glow";
      if (key === "glow") mesh.raycast = () => {};
      mesh.receiveShadow = true;
      this.buildings.add(mesh);
    }
    for (const [kind, k] of kinds) {
      const mesh = new THREE.InstancedMesh(
        this.kit(kind, this.bare),
        this.materials.get(SCENERY[kind]?.leaves ? "leaves" : "scenery"),
        k.ids.length,
      );
      k.at.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.userData.ids = k.ids;
      mesh.userData.kind = kind;
      mesh.userData.shared = true;
      mesh.castShadow = mesh.receiveShadow = true;
      this.scenery.add(mesh);
    }
    this.nightLights.geometry.dispose();
    this.nightLights.geometry = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(lamps, 3),
    );
  }

  /** A shape, node, spawn point or model as its own object. */
  single(o: Shape | Empty | Spawn | Model, helpers = true): THREE.Object3D {
    if (o.type === "shape") return this.shape(o);
    const group = new THREE.Group();
    if (o.type === "model") {
      const src = this.models.get(o.asset);
      if (src) {
        const copy = src.clone(true);
        if (o.neon) tintNeon(copy, o.neon);
        group.add(copy);
      } else if (helpers) group.add(marker("#b0b0b0", "box"));
    } else if (helpers && this.showHelpers)
      group.add(
        marker(o.type === "spawn" ? "#36c46a" : "#ffb02e", o.type === "spawn" ? "arrow" : "axes"),
      );
    return group;
  }

  private shape(o: Shape) {
    const neon = isNeon(o.name) ? "-neon" : "";
    const mesh = new THREE.Mesh(
      toGeometry(shapeMesh(o.shape).parts.get("shape")!),
      new THREE.MeshLambertMaterial({
        color: o.color,
        name: o.name.endsWith("-water") ? "shape-water" : `shape-${o.color.slice(1)}${neon}`,
      }),
    );
    if (neon) mesh.material.emissive.set(o.color);
    if (o.name.endsWith("-water"))
      Object.assign(mesh.material, { transparent: true, opacity: 0.8 });
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** The object under a ray. */
  pick(ray: THREE.Raycaster): { id: string; distance: number; point: THREE.Vector3 } | null {
    let best: { id: string; distance: number; point: THREE.Vector3 } | null = null;
    for (const hit of ray.intersectObjects([this.buildings, this.scenery, this.singles], true)) {
      if (best && hit.distance >= best.distance) continue;
      let id: string | undefined;
      const owners = hit.object.userData.owners as [number, string][] | undefined;
      if (owners) id = owners.find(([end]) => hit.faceIndex! < end)?.[1];
      else if (hit.instanceId !== undefined)
        id = (hit.object.userData.ids as string[])[hit.instanceId];
      else
        for (let n: THREE.Object3D | null = hit.object; n && !id; n = n.parent)
          id = n.userData.townId;
      if (id) best = { id, distance: hit.distance, point: hit.point };
    }
    return best;
  }

  /** Meshes you can bump into, for the test drive. */
  solids(): THREE.Object3D[] {
    return [
      ...this.land.children.filter((m) => m.name !== "town-water" && m.name !== "town-lamp"),
      // Doors stand ajar, and you walk through them.
      ...this.buildings.children.filter((m) => !["door", "pool-water", "glow"].includes(m.name)),
      ...this.scenery.children.filter((m) => SCENERY[m.userData.kind]?.solid),
      ...this.singles.children,
    ];
  }
}

/** Casts a shadow and nothing else. */
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

const marker = (color: string, kind: "axes" | "arrow" | "box") => {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color });
  if (kind === "box") {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2).translate(0, 1, 0), mat);
    mat.wireframe = true;
    g.add(m);
  } else if (kind === "axes") {
    for (const s of [
      [1.6, 0.12, 0.12],
      [0.12, 1.6, 0.12],
      [0.12, 0.12, 1.6],
    ])
      g.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(...(s as [number, number, number])).translate(0, 0.8, 0),
          mat,
        ),
      );
  } else {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 12).translate(0, 0.1, 0), mat));
    g.add(
      new THREE.Mesh(
        new THREE.ConeGeometry(0.5, 1.4, 4).rotateZ(-Math.PI / 2).translate(1.5, 0.3, 0),
        mat,
      ),
    );
    g.add(
      new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 1.2, 6).rotateX(Math.PI).translate(0, 1.5, 0),
        mat,
      ),
    );
  }
  g.userData.helper = true;
  return g;
};

const clear = (group: THREE.Group, dispose = true) => {
  for (const c of [...group.children]) {
    group.remove(c);
    if (c instanceof THREE.InstancedMesh) c.dispose();
    else if (dispose && c instanceof THREE.Mesh) c.geometry.dispose();
  }
};
