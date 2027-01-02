import * as THREE from "three";

// What the seasons and the weather do to the town's surfaces: snow settles on
// whatever faces up, rain makes the ground darker, clouds throw shadows and
// leaves change colour. One set of values serves every material.

export const weathering = {
  uSnow: { value: 0 },
  uWet: { value: 0 },
  uShade: { value: 0 },
  uDrift: { value: new THREE.Vector2() },
  uFresh: { value: 0 },
  uTurned: { value: 0 },
};

/** How much snow stays on a surface. Where it isn't listed, such as indoors, none does. */
const SNOW: Record<string, number> = {
  grass: 1,
  land: 1,
  sand: 1,
  dirt: 1,
  bank: 1,
  roof: 1,
  scenery: 1,
  leaves: 1,
  paving: 0.75,
  planks: 0.75,
  gravel: 0.75,
  walk: 0.6,
  parking: 0.55,
  sidewalk: 0.55,
  curb: 0.55,
  concrete: 0.55,
  rail: 0.8,
  steel: 0.5,
  // Streets are cleared, more or less.
  asphalt: 0.3,
  crosswalk: 0.3,
};
const snowOn = (key: string) => SNOW[key] ?? (key.startsWith("road-") ? 0.3 : 0);

export const weathered = (key: string, m: THREE.MeshLambertMaterial) => {
  const snow = snowOn(key);
  if (!snow) return;
  const leaves = key === "leaves";
  const wet = key === "grass" || key === "scenery" || leaves ? 0.12 : 0.34;
  m.customProgramCacheKey = () => `weathered-${leaves}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, weathering, {
      uHold: { value: snow },
      uSoak: { value: wet },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPlace;
        varying vec3 vUpward;
        varying float vKind;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 place = vec4(transformed, 1.0);
        vec3 upward = objectNormal;
        vKind = 0.0;
        #ifdef USE_INSTANCING
          place = instanceMatrix * place;
          upward = mat3(instanceMatrix) * upward;
          vKind = fract(sin(dot(floor(instanceMatrix[3].xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        vPlace = (modelMatrix * place).xyz;
        vUpward = normalize(mat3(modelMatrix) * upward);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uSnow;
        uniform float uWet;
        uniform float uShade;
        uniform vec2 uDrift;
        uniform float uFresh;
        uniform float uTurned;
        uniform float uHold;
        uniform float uSoak;
        varying vec3 vPlace;
        varying vec3 vUpward;
        varying float vKind;
        float speck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float patches(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(speck(i), speck(i + vec2(1.0, 0.0)), f.x),
            mix(speck(i + vec2(0.0, 1.0)), speck(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        ${leaves ? LEAVES : ""}
        float upward = normalize(vUpward).y;
        diffuseColor.rgb *= 1.0 - uWet * uSoak * smoothstep(-0.2, 0.6, upward);
        if (uShade > 0.0) {
          vec2 over = (vPlace.xz - uDrift) / 120.0;
          float cloud = patches(over) * 0.7 + patches(over * 2.7) * 0.3;
          diffuseColor.rgb *= 1.0 - uShade * smoothstep(0.5, 0.66, cloud);
        }
        if (uSnow > 0.0) {
          float lies = patches(vPlace.xz * 0.45) * 0.65 + patches(vPlace.xz * 1.9) * 0.35;
          float snow = smoothstep(lies * 0.75, lies * 0.75 + 0.3, uSnow * uHold);
          snow *= smoothstep(0.3, 0.65, upward);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.87, 0.94), snow * 0.96);
        }`,
      );
  };
};

// Only what is green on a tree is a leaf. Each tree turns its own colour.
const LEAVES = `
  if (diffuseColor.g > diffuseColor.r * 1.1 && diffuseColor.g > diffuseColor.b * 1.3) {
    float light = diffuseColor.g * 2.6;
    vec3 young = vec3(0.45, 0.62, 0.13) * light;
    vec3 old = (vKind < 0.4 ? vec3(0.86, 0.5, 0.07) : vKind < 0.72 ? vec3(0.8, 0.27, 0.05) : vec3(0.62, 0.1, 0.05)) * light;
    diffuseColor.rgb = mix(diffuseColor.rgb, young, uFresh * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, old, smoothstep(vKind * 0.5, vKind * 0.5 + 0.5, uTurned));
  }
`;
