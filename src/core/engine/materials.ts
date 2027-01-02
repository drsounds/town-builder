import * as THREE from "three";
import type { Nature } from "../sky/calendar";
import { indoorLit } from "./indoors";
import { makeGlow, makeTexture } from "./textures";
import { weathered } from "./weathering";

type TownMaterial = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

/** Keys whose mesh colour comes from the vertices. */
const TINTED =
  /^(facade-|shopfront|roof|plinth|plaster|kit|scenery|leaves|neon|shade|glow|floor-|paper-|door|glass|art:)/;
const GROUND = new Set([
  "grass",
  "land",
  "paving",
  "parking",
  "sand",
  "dirt",
  "walk",
  "gravel",
  "bed",
]);

const SEASONAL = { grass: true, land: true };

/** Posters carry their whole design in their key. */
const materialName = (key: string) => {
  const [, kind, design] = /^(art|neon):\["(\w+)"/.exec(key) ?? [];
  return kind ? `poster-${design}` : key;
};

/**
 * One Lambert material per key, except that neon and lamp shades shine without light. The water material is called "town-water",
 * so that the exported .glb marks water by its "-water" suffix.
 */
export class Materials {
  private readonly all = new Map<string, TownMaterial>();
  private grass: Nature["grass"] = [1, 1, 1];
  /** 0 by day, 1 in the dark. */
  night = 0;
  private seeThrough = false;

  get(key: string): TownMaterial {
    const old = this.all.get(key);
    if (old) return old;
    if (key === "glow") {
      const glow = this.shine();
      this.all.set(key, glow);
      return glow;
    }
    if (key.startsWith("neon") || key === "shade") {
      const neon = new THREE.MeshBasicMaterial({ map: makeTexture(key), vertexColors: true });
      neon.name = materialName(key);
      this.all.set(key, neon);
      return neon;
    }
    const m = new THREE.MeshLambertMaterial({
      map: makeTexture(key === "pool-water" ? "water" : key),
      vertexColors: TINTED.test(key),
    });
    m.name = key === "water" ? "town-water" : materialName(key);
    const glow = makeGlow(key);
    if (glow) {
      m.emissiveMap = glow;
      m.emissive.set("#ffffff");
      m.emissiveIntensity = this.night;
    }
    if (key === "lamp") m.emissive.set("#fff0c0");
    if (key === "water") {
      m.transparent = true;
      m.opacity = 0.82;
      m.depthWrite = false;
    }
    if (key === "pool-water") {
      // Seen from under water too.
      Object.assign(m, { transparent: true, opacity: 0.5, depthWrite: false });
      m.side = THREE.DoubleSide;
      m.color.set("#9fe6f2");
    }
    if (key === "glass") {
      m.transparent = true;
      m.opacity = 0.32;
      m.depthWrite = false;
    }
    if (key === "crosswalk" || key === "walk" || key === "gravel") {
      m.polygonOffset = true;
      m.polygonOffsetFactor = -2;
      m.polygonOffsetUnits = -2;
    }
    weathered(key, m);
    indoorLit(key, m);
    if (key in SEASONAL) m.color.setRGB(...this.grass);
    this.all.set(key, m);
    this.applySeeThrough(key, m);
    return m;
  }

  /** The light that neon throws on the wall around it. Adds to what is there, also in fog. */
  private shine() {
    const m = new THREE.MeshBasicMaterial({
      name: "glow",
      map: makeTexture("glow"),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <fog_fragment>",
        THREE.ShaderChunk.fog_fragment.replace("fogColor", "vec3(0.0)"),
      );
    };
    this.dim(m);
    return m;
  }
  private dim(m: TownMaterial) {
    m.opacity = this.night * 0.75;
    m.visible = m.opacity > 0.02;
  }

  setNight(night: number) {
    this.night = night;
    const glow = this.all.get("glow");
    if (glow) this.dim(glow);
    for (const m of this.all.values())
      if ("emissiveMap" in m && m.emissiveMap) m.emissiveIntensity = night;
  }

  /** Grass and bare land fade and freshen through the year. */
  setGrass(grass: Nature["grass"]) {
    this.grass = grass;
    for (const key in SEASONAL)
      (this.all.get(key) as THREE.MeshLambertMaterial)?.color.setRGB(...grass);
  }

  /** Underground view: the ground turns to glass so that tunnels show. */
  setSeeThrough(on: boolean) {
    this.seeThrough = on;
    for (const [k, m] of this.all) this.applySeeThrough(k, m);
  }

  private applySeeThrough(key: string, m: TownMaterial) {
    if (!GROUND.has(key)) return;
    m.transparent = this.seeThrough;
    m.opacity = this.seeThrough ? 0.22 : 1;
    m.depthWrite = !this.seeThrough;
    m.needsUpdate = true;
  }

  flow(time: number) {
    for (const key of ["water", "pool-water"])
      this.all.get(key)?.map?.offset.set((time * 0.015) % 1, (time * 0.03) % 1);
  }
}

export const toGeometry = (part: { positions: number[]; uvs: number[]; colors: number[] }) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(part.positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(part.uvs, 2));
  if (part.colors.length) g.setAttribute("color", new THREE.Float32BufferAttribute(part.colors, 3));
  g.computeVertexNormals();
  return g;
};
