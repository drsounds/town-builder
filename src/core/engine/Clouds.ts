import * as THREE from "three";

// Puffy clouds, after clouds-3d in drsounds/soarfulness: every puff is a quad
// that faces the camera and is shaded as a soft ball, and puffs are grouped
// into clusters with a flat base. All of them are one draw call. The vertex
// shader wraps them into a square around the camera, so they never end.

const TILE = 3000;
const CLUSTERS = 210;
const PUFFS = 9;
const BASE = 230;
const TALL = 55;

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const VERT = `
  attribute vec3 aOffset;
  attribute float aRadius;
  uniform vec3 uCenter;
  uniform vec2 uDrift;
  uniform vec3 uLight;
  varying vec2 vUv;
  varying float vHeight;
  varying float vEdge;
  varying vec3 vLight;
  void main() {
    vec2 rel = mod(aOffset.xz + uDrift - uCenter.xz + ${(TILE / 2).toFixed(1)}, ${TILE.toFixed(1)}) - ${(TILE / 2).toFixed(1)};
    vEdge = 1.0 - smoothstep(0.3, 0.5, length(rel) / ${TILE.toFixed(1)});
    vec3 world = vec3(uCenter.x + rel.x, ${BASE.toFixed(1)} + aOffset.y * ${TALL.toFixed(1)} + aRadius * 0.35, uCenter.z + rel.y);
    vec4 mv = viewMatrix * vec4(world, 1.0);
    mv.xy += position.xy * aRadius * 2.0;
    vUv = position.xy * 2.0;
    vHeight = aOffset.y;
    vLight = normalize((viewMatrix * vec4(uLight, 0.0)).xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = `
  uniform float uOpacity;
  uniform vec3 uLit;
  uniform vec3 uShadow;
  uniform vec3 uHaze;
  varying vec2 vUv;
  varying float vHeight;
  varying float vEdge;
  varying vec3 vLight;
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float lambert = clamp(dot(vec3(vUv, sqrt(1.0 - r2)), vLight) * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uShadow, uLit, 0.25 + 0.75 * lambert) * mix(0.82, 1.0, vHeight);
    col = mix(uHaze, col, 0.35 + 0.65 * vEdge);
    float alpha = pow(1.0 - r2, 1.5) * 0.85 * uOpacity * vEdge;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export class Clouds {
  private readonly uniforms = {
    uCenter: { value: new THREE.Vector3() },
    uDrift: { value: new THREE.Vector2() },
    uLight: { value: new THREE.Vector3(0, 1, 0) },
    uOpacity: { value: 0 },
    uLit: { value: new THREE.Color() },
    uShadow: { value: new THREE.Color() },
    uHaze: { value: new THREE.Color() },
  };
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private opacity = 0;

  constructor(scene: THREE.Scene) {
    const rnd = random(37);
    const offsets: number[] = [];
    const radii: number[] = [];
    for (let c = 0; c < CLUSTERS; c++) {
      const [x, z] = [(rnd() - 0.5) * TILE, (rnd() - 0.5) * TILE];
      const wide = 35 + rnd() * 85;
      const tall = 0.45 + 0.55 * rnd();
      for (let p = 0; p < PUFFS; p++) {
        const turn = rnd() * Math.PI * 2;
        const out = Math.sqrt(rnd()) * wide;
        // Large and high in the middle, low and small at the rim.
        const mid = 1 - out / wide;
        offsets.push(
          x + Math.cos(turn) * out,
          rnd() * tall * (0.35 + 0.65 * mid),
          z + Math.sin(turn) * out * 0.75,
        );
        radii.push((14 + rnd() * 30) * (0.6 + 0.6 * mid));
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
    g.setAttribute("aRadius", new THREE.InstancedBufferAttribute(new Float32Array(radii), 1));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.name = "clouds";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  set(o: {
    amount: number;
    /** How closed the sky is, which makes the clouds grey. */
    cover: number;
    drift: THREE.Vector2;
    light: THREE.Vector3;
    lit: THREE.Color;
    day: number;
    haze: THREE.Color;
  }) {
    const u = this.uniforms;
    u.uDrift.value.copy(o.drift);
    u.uLight.value.copy(o.light);
    u.uHaze.value.copy(o.haze);
    const light = (0.09 + 0.91 * o.day) * (1 - o.cover * 0.5);
    u.uLit.value
      .set("#ffffff")
      .lerp(o.lit, 0.5 * (1 - o.cover))
      .multiplyScalar(light);
    u.uShadow.value.set("#a9b6c8").multiplyScalar(light * 0.85);
    this.mesh.geometry.instanceCount = Math.ceil(CLUSTERS * o.amount) * PUFFS;
    this.opacity = Math.min(1, o.amount * 5);
  }

  /** While building, clouds never come between the camera and the town. */
  follow(camera: THREE.Camera, building: boolean) {
    const { x, y, z } = camera.position;
    this.uniforms.uCenter.value.set(x, y, z);
    const below = building ? 1 - THREE.MathUtils.smoothstep(y, BASE * 0.45, BASE * 0.85) : 1;
    this.uniforms.uOpacity.value = this.opacity * below;
    this.mesh.visible = this.uniforms.uOpacity.value > 0.01;
  }
}
