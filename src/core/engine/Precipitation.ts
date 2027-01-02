import * as THREE from "three";
import type { Weather } from "../sky/weather";

// Rain and snow around the camera, after rain and snow in
// drsounds/soarfulness. Each drop or flake is a quad. The vertex shader works
// out its place from its seed, the time and the camera, and wraps it into a
// box around the camera.
//
// Nothing falls through roofs: a picture of the town from above holds the
// height of whatever is on top, and drops below it are hidden.

const MOST = 14000;
const HALF = new THREE.Vector3(20, 12, 20);
// Every speed is a multiple of 0.1, so that after this many boxes all drops line up again.
const WRAP = 10;
const SHELTER = 26;
const PICTURE = 192;

const VERT = `
  attribute vec4 aSeed;
  uniform vec3 uCamera;
  uniform vec3 uHalf;
  uniform vec3 uDrift;
  uniform vec3 uTrail;
  uniform float uWidth;
  uniform float uSway;
  uniform float uTime;
  uniform float uPixel;
  uniform sampler2D uShelter;
  uniform vec3 uShelterAt;
  uniform float uSheltered;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float speed = 0.8 + floor(aSeed.w * 4.999) * 0.1;
    vec3 head = aSeed.xyz * uHalf * 2.0 + uDrift * speed;
    float turn = aSeed.w * 6.2832 + uTime * (0.6 + aSeed.x * 0.8);
    head.xz += vec2(sin(turn), cos(turn * 0.83)) * uSway;
    head = mod(head - uCamera + uHalf, uHalf * 2.0) - uHalf + uCamera;
    float roof = -1e5;
    if (uSheltered > 0.5) {
      vec2 at = (head.xz - uShelterAt.xz) / ${(SHELTER * 2).toFixed(1)};
      roof = texture2D(uShelter, vec2(at.x, -at.y) + 0.5).r;
    }
    vec4 mv = viewMatrix * vec4(head, 1.0);
    vec3 along = (viewMatrix * vec4(uTrail * speed, 0.0)).xyz;
    float far = max(-mv.z, 0.05);
    float wide = uWidth * (0.7 + aSeed.y * 0.6);
    // At least about a pixel wide. Thinner ones fade instead of flickering.
    float drawn = max(wide, far * uPixel * 1.2);
    vec2 side = length(along.xy) > 1e-5 ? normalize(vec2(-along.y, along.x)) : vec2(1.0, 0.0);
    vec2 up = vec2(-side.y, side.x);
    mv.xyz += along * (position.y + 0.5);
    mv.xy += (side * position.x + up * position.y) * drawn;
    vUv = position.xy * 2.0;
    vec3 rel = abs(head - uCamera) / uHalf;
    vAlpha = (1.0 - smoothstep(0.7, 1.0, max(max(rel.x, rel.z), rel.y)))
      * smoothstep(0.8, 4.0, far) * clamp(wide / drawn, 0.2, 1.0);
    gl_Position = head.y < roof + 0.05 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * mv;
  }
`;
const FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uRound;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float r = mix(abs(vUv.x), length(vUv), uRound);
    float a = (1.0 - smoothstep(0.3, 1.0, r)) * vAlpha * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

const falling = (round: boolean, width: number, color: string, opacity: number) => {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  const seeds = Float32Array.from({ length: MOST * 4 }, () => Math.random());
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  const uniforms = {
    uCamera: { value: new THREE.Vector3() },
    uHalf: { value: HALF },
    uDrift: { value: new THREE.Vector3() },
    uTrail: { value: new THREE.Vector3() },
    uWidth: { value: width },
    uSway: { value: 0 },
    uTime: { value: 0 },
    uPixel: { value: 0.001 },
    uShelter: { value: null as THREE.Texture | null },
    uShelterAt: { value: new THREE.Vector3() },
    uSheltered: { value: 0 },
    uColor: { value: new THREE.Color(color) },
    uOpacity: { value: opacity },
    uRound: { value: round ? 1 : 0 },
  };
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = round ? "snowfall" : "rainfall";
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 10;
  return { mesh, uniforms, color: new THREE.Color(color) };
};

/** Writes how high each point is. */
const heights = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `
    varying float vY;
    void main() {
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      p = modelMatrix * p;
      vY = p.y;
      gl_Position = projectionMatrix * viewMatrix * p;
    }
  `,
  fragmentShader: `
    varying float vY;
    void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }
  `,
});

export class Precipitation {
  private readonly rain = falling(false, 0.014, "#c6d2e2", 0.55);
  private readonly snow = falling(true, 0.055, "#f6f9ff", 0.95);
  private wind = 0;
  private time = 0;
  private readonly above = new THREE.OrthographicCamera(
    -SHELTER,
    SHELTER,
    SHELTER,
    -SHELTER,
    1,
    900,
  );
  private picture: THREE.WebGLRenderTarget | null = null;
  private readonly taken = new THREE.Vector3(Infinity, 0, 0);
  private age = Infinity;

  constructor(scene: THREE.Scene) {
    scene.add(this.rain.mesh, this.snow.mesh);
  }

  get falls() {
    return this.rain.mesh.visible || this.snow.mesh.visible;
  }

  set(w: Weather, light: number) {
    this.wind = w.wind;
    for (const [f, much] of [
      [this.rain, w.rain],
      [this.snow, w.snow],
    ] as const) {
      const count = Math.round(MOST * much);
      f.mesh.visible = count > 50;
      f.mesh.geometry.instanceCount = count;
      f.uniforms.uColor.value.copy(f.color).multiplyScalar(light);
    }
  }

  hide() {
    this.rain.mesh.visible = this.snow.mesh.visible = false;
  }

  follow(camera: THREE.PerspectiveCamera, dt: number) {
    if (!this.falls) return;
    this.time += dt;
    for (const [f, fall, blown] of [
      [this.rain, 9, 5],
      [this.snow, 1.3, 2.4],
    ] as const) {
      const v = VELOCITY.set(this.wind * blown, -fall, this.wind * blown * 0.35);
      const u = f.uniforms;
      u.uCamera.value.copy(camera.position);
      u.uDrift.value.addScaledVector(v, dt);
      for (const k of ["x", "y", "z"] as const) u.uDrift.value[k] %= HALF[k] * 2 * WRAP;
      // Drops are streaks as long as they fall while the eye blinks.
      u.uTrail.value.copy(v).multiplyScalar(f === this.rain ? -0.055 : 0);
      u.uSway.value = f === this.rain ? 0 : 0.35;
      u.uTime.value = this.time;
      u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, innerHeight);
    }
  }

  /**
   * Takes the picture from above, when the camera has moved enough. `hide` is
   * what isn't a roof.
   */
  shelter(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    hide: THREE.Object3D[],
    dt: number,
    on: boolean,
  ) {
    for (const f of [this.rain, this.snow]) f.uniforms.uSheltered.value = on ? 1 : 0;
    if (!on || !this.falls) return;
    this.age += dt;
    const { x, y, z } = camera.position;
    if (this.age < 1 && Math.hypot(x - this.taken.x, z - this.taken.z) < 3) return;
    this.age = 0;
    this.taken.copy(camera.position);
    this.picture ??= new THREE.WebGLRenderTarget(PICTURE, PICTURE, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.above.position.set(x, y + 400, z);
    this.above.up.set(0, 0, -1);
    this.above.lookAt(x, y, z);
    const shown = [this.rain.mesh, this.snow.mesh, ...hide].filter((o) => o.visible);
    const was = {
      background: scene.background,
      shadows: renderer.shadowMap.autoUpdate,
      clear: renderer.getClearColor(new THREE.Color()),
      alpha: renderer.getClearAlpha(),
    };
    for (const o of shown) o.visible = false;
    scene.background = null;
    scene.overrideMaterial = heights;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.picture);
    renderer.clear();
    renderer.render(scene, this.above);
    renderer.setRenderTarget(null);
    renderer.setClearColor(was.clear, was.alpha);
    renderer.shadowMap.autoUpdate = was.shadows;
    scene.overrideMaterial = null;
    scene.background = was.background;
    for (const o of shown) o.visible = true;
    for (const f of [this.rain, this.snow]) {
      f.uniforms.uShelter.value = this.picture.texture;
      f.uniforms.uShelterAt.value.copy(this.taken);
    }
  }
}

const VELOCITY = new THREE.Vector3();
