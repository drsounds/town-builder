import * as THREE from "three";
import { moonPhase, natureOf, sunAt, type Nature } from "../sky/calendar";
import { WEATHERS, type Weather, type WeatherKind } from "../sky/weather";
import { Clouds } from "./Clouds";
import { indoors } from "./indoors";
import { Precipitation } from "./Precipitation";

/** Colours for a height of the sun, in degrees above the horizon. */
type Key = { h: number; top: string; low: string; sun: string; power: number; fill: number };
const KEYS: Key[] = [
  { h: -90, top: "#0a1230", low: "#1c2747", sun: "#7f95d8", power: 0.5, fill: 0.75 },
  { h: -14, top: "#0a1230", low: "#1c2747", sun: "#7f95d8", power: 0.5, fill: 0.75 },
  { h: -7, top: "#1a2450", low: "#54466e", sun: "#8a90cc", power: 0.4, fill: 0.85 },
  // The sun hands over to the moon here, so the light is at its weakest.
  { h: -4, top: "#33437f", low: "#b9736e", sun: "#d89a90", power: 0.15, fill: 1.05 },
  { h: 1, top: "#5a73b4", low: "#f5ab78", sun: "#ffab6b", power: 1.5, fill: 1.3 },
  { h: 7, top: "#5688c6", low: "#eed3b4", sun: "#ffd6a0", power: 2.2, fill: 1.5 },
  { h: 16, top: "#4f93d2", low: "#cfe4ee", sun: "#fff0d2", power: 2.6, fill: 1.7 },
  { h: 90, top: "#4f93d2", low: "#cfe4ee", sun: "#fff0d2", power: 2.6, fill: 1.7 },
];
const HANDOVER = -4;
const LOWEST = Math.sin(THREE.MathUtils.degToRad(13));

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

const DOME_VERT = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const DOME_FRAG = `
  uniform vec3 uTop;
  uniform vec3 uLow;
  uniform vec3 uSun;
  uniform vec3 uSunColor;
  uniform vec3 uMoon;
  uniform float uOpen;
  uniform float uStars;
  varying vec3 vDir;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uLow, uTop, clamp(d.y * 2.2, 0.0, 1.0));
    float over = smoothstep(-0.02, 0.06, d.y);
    vec3 cell = floor(d * 110.0);
    float h = hash(cell);
    float star = step(0.994, h) * (1.0 - smoothstep(0.08, 0.34, length(fract(d * 110.0) - 0.5)));
    col += vec3(0.85, 0.9, 1.0) * star * uStars * smoothstep(0.05, 0.4, d.y) * (0.4 + 0.6 * fract(h * 977.0));
    float s = dot(d, uSun);
    col += uSunColor * uOpen * over * (0.5 * pow(max(s, 0.0), 220.0) + 0.14 * pow(max(s, 0.0), 12.0));
    col = mix(col, vec3(1.0, 0.97, 0.88), smoothstep(0.99925, 0.99945, s) * uOpen * over);
    // The moon is a ball lit by the sun, which gives it its phase.
    vec3 o = (d - uMoon * dot(d, uMoon)) / 0.03;
    float r = length(o);
    if (r < 1.0 && dot(d, uMoon) > 0.0) {
      float lit = smoothstep(-0.05, 0.2, dot(o - uMoon * sqrt(1.0 - r * r), uSun));
      float face = 0.82 + 0.18 * hash(floor(o * 3.0 + 7.0));
      col = mix(col, vec3(0.95, 0.94, 0.88) * face, lit * (1.0 - smoothstep(0.9, 1.0, r)) * uOpen * over);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Sun, moon, sky, clouds, fog, rain and snow for a date, an hour and a kind of weather. */
export class Sky {
  readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.HemisphereLight();
  private readonly uniforms = {
    uTop: { value: new THREE.Color() },
    uLow: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uMoon: { value: new THREE.Vector3(0, -1, 0) },
    uOpen: { value: 1 },
    uStars: { value: 0 },
  };
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly fog = new THREE.Fog("#ffffff", 300, 1400);
  private readonly background = new THREE.Color();
  private readonly clouds: Clouds;
  readonly precipitation: Precipitation;
  /** Where the light comes from, and where it is going to come from. */
  private readonly dir = new THREE.Vector3(0, 1, 0);
  private readonly aim = new THREE.Vector3(0, 1, 0);
  private fresh = true;
  /** The weather as it shows, on its way to the one asked for. */
  private readonly now: Weather = { ...WEATHERS.fair };
  /** Snow on the ground and wetness, which come and go more slowly. */
  settled = 0;
  wet = 0;
  nature: Nature = natureOf(0);
  /** 0 by day, 1 in the dark. */
  night = 0;
  /** How far the wind has carried the clouds. */
  readonly drift = new THREE.Vector2();
  private flash = 0;
  /** Lightning strikes. */
  onFlash = () => {};
  private nextFlash = 6;
  private readonly still =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private readonly scene: THREE.Scene) {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: DOME_VERT,
        fragmentShader: DOME_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.dome.name = "sky";
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.15;
    this.clouds = new Clouds(scene);
    this.precipitation = new Precipitation(scene);
    scene.add(this.sun, this.sun.target, this.fill, this.dome);
    scene.fog = this.fog;
    scene.background = this.background;
  }

  /** The weather as it shows right now. */
  get weather(): Weather {
    return this.now;
  }

  /** What is higher up than any roof. */
  get above() {
    return [this.dome, this.clouds.mesh];
  }

  /** Cloud shadows on the ground: none in the dark or under a closed sky. */
  get shade() {
    const { clouds, cover } = this.now;
    return clamp(clouds * 1.6, 0, 1) * (1 - cover) * (1 - this.night) * 0.4;
  }

  update(dt: number, ms: number, kind: WeatherKind) {
    const ease = (seconds: number) => (this.fresh ? 1 : 1 - Math.exp(-dt / seconds));
    const w = this.now;
    const to = WEATHERS[kind];
    for (const k of Object.keys(w) as (keyof Weather)[]) w[k] += (to[k] - w[k]) * ease(1.4);
    this.nature = natureOf(ms);
    this.settled += (Math.max(this.nature.snow, to.snow) - this.settled) * ease(3);
    this.wet += (to.rain - this.wet) * ease(to.rain ? 2 : 8);
    const blow = 3 + w.wind * 16;
    this.drift.x += dt * blow;
    this.drift.y += dt * blow * 0.35;

    const sun = sunAt(ms);
    const i = Math.max(
      1,
      KEYS.findIndex((k) => k.h >= sun.height),
    );
    const [a, b] = [KEYS[i - 1], KEYS[i]];
    const t = (sun.height - a.h) / (b.h - a.h);
    const mix = (out: THREE.Color, x: string, y: string) => out.set(x).lerp(SCRATCH.set(y), t);
    const u = this.uniforms;
    // Closed skies lose their colour.
    const grey = (c: THREE.Color, light: number) => {
      const l = (c.r * 0.3 + c.g * 0.55 + c.b * 0.15) * light;
      return c.lerp(SCRATCH.setRGB(l * 0.94, l, l * 1.08), smooth(w.cover, 0, 0.8) * 0.92);
    };
    grey(mix(u.uTop.value, a.top, b.top), 1.15);
    grey(mix(u.uLow.value, a.low, b.low), 0.72);

    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (w.storm > 0.6 && (this.nextFlash -= dt) < 0) {
      if (!this.still) this.flash = 1;
      this.onFlash();
      this.nextFlash = 7 + Math.random() * 12;
    }
    u.uTop.value.lerp(SCRATCH.set("#aab4d8"), this.flash * 0.4);

    const moon = sunAt(ms - moonPhase(ms) * 864e5).dir;
    u.uSun.value.set(...sun.dir);
    u.uMoon.value.set(...moon);
    u.uOpen.value = 1 - smooth(w.cover, 0.1, 0.7);
    u.uStars.value = (1 - smooth(sun.height, -14, -6)) * u.uOpen.value;
    mix(this.sun.color, a.sun, b.sun);
    u.uSunColor.value.copy(this.sun.color);
    this.sun.intensity = (a.power + (b.power - a.power) * t) * (1 - w.cover * 0.66);
    this.sun.shadow.intensity = 1 - w.cover * 0.6;
    this.fill.intensity =
      (a.fill + (b.fill - a.fill) * t) * (1 - w.cover * w.cover * 0.25) + this.flash * 1.2;
    this.fill.color.copy(u.uTop.value).lerp(SCRATCH.set("#ffffff"), 0.55);
    this.fill.groundColor.copy(u.uLow.value).multiplyScalar(0.55);
    this.fog.color.copy(u.uLow.value);
    this.background.copy(u.uLow.value);
    this.night = Math.max(1 - smooth(sun.height, -6, 3), (w.cover - 0.6) * 0.7, 0);

    // Indoors, the sky and what the sun lights up outside come in at the windows.
    indoors.uNight.value = this.night;
    const day = indoors.uDay.value.copy(this.fill.color).multiplyScalar(this.fill.intensity * 1.3);
    day.add(SCRATCH.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.35));
    indoors.uDim.value.setRGB(0.34, 0.33, 0.34).add(SCRATCH.copy(day).multiplyScalar(0.2));

    // By day the light is the sun, and by night the moon or, without one, the sky.
    if (sun.height > HANDOVER) this.aim.copy(u.uSun.value);
    else if (moon[1] > 0.15) this.aim.copy(u.uMoon.value);
    else this.aim.set(-0.45, 0.8, 0.5);
    this.aim.y = Math.max(0, this.aim.y);
    // A light lower than this would make endless shadows.
    const flat = Math.hypot(this.aim.x, this.aim.z) || 1;
    if (this.aim.y < LOWEST) {
      const k = Math.sqrt(1 - LOWEST * LOWEST) / flat;
      this.aim.set(this.aim.x * k, LOWEST, this.aim.z * k);
    }
    this.dir.lerp(this.aim, ease(0.35)).normalize();

    this.clouds.set({
      amount: w.clouds,
      cover: w.cover,
      drift: this.drift,
      light: this.dir,
      lit: this.sun.color,
      day: smooth(sun.height, -8, 12),
      haze: u.uLow.value,
    });
    this.precipitation.set(w, 1 - smooth(-sun.height, 0, 10) * 0.75);
    this.fresh = false;
  }

  /** Keeps the shadow map, the dome, the clouds and the rain around what the camera looks at. */
  follow(
    camera: THREE.PerspectiveCamera,
    focus: THREE.Vector3,
    reach: number,
    dt: number,
    building: boolean,
  ) {
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.9);
    this.clouds.follow(camera, building);
    this.precipitation.follow(camera, dt);
    const r = clamp(reach, 45, 380);
    const s = this.sun.shadow.camera;
    if (Math.abs(s.right - r) > 1) {
      s.left = s.bottom = -r;
      s.right = s.top = r;
      s.near = 1;
      s.far = r * 5 + 200;
      s.updateProjectionMatrix();
    }
    // Whole shadow-map texels, so that edges don't crawl while moving.
    const q = (2 * r) / 1024;
    this.sun.target.position.set(Math.round(focus.x / q) * q, focus.y, Math.round(focus.z / q) * q);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.dir, r * 2 + 80);
    const thick = this.now.fog;
    // While building and from up in the air, the town still shows through the fog.
    const see = building ? reach * 1.8 : reach + Math.max(0, camera.position.y);
    this.fog.near = THREE.MathUtils.lerp(Math.max(250, reach * 1.6), see * 0.1, thick);
    this.fog.far = THREE.MathUtils.lerp(
      Math.max(1300, reach * 6),
      see * 1.7 + 20,
      Math.sqrt(thick),
    );
  }
}

const SCRATCH = new THREE.Color();
