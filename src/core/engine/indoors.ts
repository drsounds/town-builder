import * as THREE from "three";
import type { Building } from "../doc/types";
import { levelsOf } from "../geometry/buildings";
import { BRIGHTEST, floorLight, lightPlaces, type FloorLight } from "../geometry/light";

// Light inside the buildings. Every floor's light is a small picture, all in
// one texture, and a corner knows its place there ("indoors": column, row and
// whether it is indoors at all). Indoors that takes the place of the sky.

const WIDTH = 2048;
const HIGHEST = 4096;
/** Light for what has no floor of its own, such as an elevator on its way: a lit room. */
const LIT = 4;

const blank = (rows: number) => {
  const t = new THREE.DataTexture(new Uint8Array(WIDTH * rows * 4), WIDTH, rows);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  const lamp = [170, 165, 150, 70];
  for (let j = 0; j < LIT; j++)
    for (let k = 0; k < LIT; k++) t.image.data!.set(lamp, (j * WIDTH + k) * 4);
  t.needsUpdate = true;
  return t;
};

export const indoors = {
  uFloors: { value: blank(LIT) },
  /** Daylight right at a window. */
  uDay: { value: new THREE.Color() },
  /** What reaches even a room without windows or lamps. */
  uDim: { value: new THREE.Color() },
  uNight: { value: 0 },
  /** Without shadows the sun would shine through the roof. */
  uSunIn: { value: 1 },
};

/** The floors whose light is in the texture, and where. */
let places = new Map<FloorLight, [x: number, y: number]>();

/** Puts the light of every floor of these buildings in the texture. */
export const lightFloors = (buildings: Building[]) => {
  const floors = new Set<FloorLight>();
  for (const b of buildings)
    for (const level of levelsOf(b)) {
      const f = floorLight(b, level);
      if (f) floors.add(f);
    }
  if (floors.size === places.size && [...floors].every((f) => places.has(f))) return;
  places = new Map();
  let [x, y, row] = [LIT, 0, LIT];
  for (const f of [...floors].sort((a, b) => b.h - a.h)) {
    if (x + f.w > WIDTH) [x, y, row] = [0, y + row, 0];
    // So many different floors don't fit: the rest are lit evenly.
    if (y + f.h > HIGHEST) break;
    places.set(f, [x, y]);
    x += f.w;
    row = Math.max(row, f.h);
  }
  const rows = Math.max(LIT, Math.ceil((y + row) / 64) * 64);
  const t = blank(Math.min(HIGHEST, rows));
  for (const [f, [px, py]] of places)
    for (let j = 0; j < f.h; j++)
      t.image.data!.set(
        f.data.subarray(j * f.w * 4, (j + 1) * f.w * 4),
        ((py + j) * WIDTH + px) * 4,
      );
  indoors.uFloors.value.dispose();
  indoors.uFloors.value = t;
};

const cache = new WeakMap<number[], { b: Building["interior"]; at: Float32Array }>();
/** Adds where the corners of a part of a building get their light, as the attribute "indoors". */
export const indoorPlaces = (b: Building, positions: number[]): Float32Array => {
  let known = cache.get(positions);
  if (!known || known.b !== b.interior)
    cache.set(positions, (known = { b: b.interior, at: lightPlaces(b, positions) }));
  const out = known.at.slice();
  for (let i = 0; i < out.length; i += 3) {
    if (Number.isNaN(out[i + 2])) {
      out[i + 2] = 0;
      continue;
    }
    const at = places.get(floorLight(b, out[i + 2])!);
    out[i] = at ? out[i] + at[0] : LIT / 2;
    out[i + 1] = at ? out[i + 1] + at[1] : LIT / 2;
    out[i + 2] = 1;
  }
  return out;
};

/** Lights a whole mesh as in a lit room, such as an elevator's cabin. */
export const litRoom = (g: THREE.BufferGeometry) => {
  const n = g.getAttribute("position").count;
  const at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) at.set([LIT / 2, LIT / 2, 1], i * 3);
  return g.setAttribute("indoors", new THREE.BufferAttribute(at, 3));
};

/** What can be inside a building. */
const INDOORS = /^(kit|plaster|door|glass|floor-|paper-|art:|pool-)/;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace(
    "getPointLightInfo( pointLight, geometryPosition, directLight );",
    "$& directLight.color *= 1.0 - vIndoors.z;",
  )
  .replace(
    "getDirectionalLightInfo( directionalLight, directLight );",
    "$& directLight.color *= mix(1.0, uSunIn, vIndoors.z);",
  )
  // The margin that keeps sunny streets clean would let sun in under every ceiling.
  .replaceAll("directionalLightShadow.shadowBias", "$& * (1.0 - 0.9 * vIndoors.z)");

export const indoorLit = (key: string, m: THREE.MeshLambertMaterial) => {
  if (!INDOORS.test(key)) return;
  m.customProgramCacheKey = () => "indoors";
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, indoors);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 indoors;
        varying vec3 vIndoors;`,
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIndoors = indoors;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uFloors;
        uniform vec3 uDay;
        uniform vec3 uDim;
        uniform float uNight;
        uniform float uSunIn;
        varying vec3 vIndoors;
        vec3 roomLight(vec3 n) {
          vec4 at = texture2D(uFloors, vIndoors.xy / vec2(textureSize(uFloors, 0)));
          at *= at * ${BRIGHTEST.toFixed(1)};
          // Where the day is bright enough, the lamps hardly show.
          float lamps = 3.0 * mix(1.0 - 0.75 * min(at.a * 1.5, 1.0), 1.0, uNight);
          float facing = 0.87 + 0.13 * n.y - 0.1 * abs(n.x) * (1.0 - abs(n.y));
          return facing * (uDim + uDay * at.a + at.rgb * lamps);
        }`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        `${LIGHTS}
        if (vIndoors.z > 0.5) irradiance = roomLight(inverseTransformDirection(normal, viewMatrix));`,
      );
  };
};
