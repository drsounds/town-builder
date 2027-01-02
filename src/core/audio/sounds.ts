import * as THREE from "three";
import { ui } from "../store";

// Plays the sounds in files/. They all come from freesound.org and are in the
// public domain (CC0), see docs/sounds.md.

type Spec = {
  /** Loudness, from 0 to 1. */
  gain: number;
  /** For sounds with a place: up to here (in meters) they are at full strength. */
  near?: number;
  /** Seconds of a file that goes round. It has a margin at both ends. */
  loop?: number;
  /** The file holds this many takes of the same sound, one after the other. */
  takes?: number;
  /** Other files to choose from. */
  also?: string[];
  /** How much the pitch varies from time to time. */
  vary?: number;
  /** Behind a wall, sounds are muffled. Left out: right at the listener, never muffled. */
  where?: "outside" | "inside";
};

export const SOUNDS = {
  "step-stone": { gain: 0.3, takes: 6, vary: 0.08 },
  "step-grass": { gain: 0.3, takes: 6, vary: 0.08 },
  "step-snow": { gain: 0.35, takes: 6, vary: 0.08 },
  "step-wood": { gain: 0.35, takes: 3, vary: 0.12 },
  "step-ladder": { gain: 0.35, takes: 5, vary: 0.08 },
  swim: { gain: 0.45, takes: 5, vary: 0.1 },
  land: { gain: 0.45, vary: 0.1 },
  splash: { gain: 0.6, vary: 0.1 },

  "car-engine": { gain: 0.5, near: 5, loop: 6, where: "outside" },
  "car-start": { gain: 0.5, near: 5, where: "outside" },
  "car-skid": { gain: 0.4, near: 6, vary: 0.1, where: "outside" },
  "car-crash": { gain: 0.8, near: 8, vary: 0.1, where: "outside" },
  "car-bump": { gain: 0.5, near: 6, vary: 0.15, where: "outside" },
  "car-door": { gain: 0.5, near: 4, vary: 0.05, where: "outside" },
  "car-horn": { gain: 0.45, near: 8, also: ["car-horn-2"], vary: 0.06, where: "outside" },

  rain: { gain: 0.6, loop: 13, where: "outside" },
  "rain-roof": { gain: 0.45, loop: 11 },
  wind: { gain: 0.6, loop: 18, where: "outside" },
  thunder: { gain: 1, also: ["thunder-2", "thunder-3"], vary: 0.1, where: "outside" },
  birds: { gain: 0.9, loop: 23, where: "outside" },
  crickets: { gain: 0.35, loop: 11, where: "outside" },
  city: { gain: 0.5, loop: 18, where: "outside" },
  waves: { gain: 0.8, loop: 20, where: "outside" },

  "lift-motor": { gain: 0.4, near: 2.5, loop: 3.2, where: "inside" },
  "lift-door": { gain: 0.5, near: 3, vary: 0.04, where: "inside" },
  "lift-bell": { gain: 0.25, near: 4, where: "inside" },
  "lift-button": { gain: 0.5 },
  "lift-jolt": { gain: 0.9, near: 5, vary: 0.06, where: "inside" },
  "lift-snap": { gain: 0.9, near: 6, where: "inside" },
  "lift-crash": { gain: 1, near: 12, where: "inside" },
  "lift-debris": { gain: 0.6, near: 7, where: "inside" },
  "lift-reset": { gain: 0.6, near: 5, where: "inside" },
  "lift-alarm": { gain: 0.25, near: 4, loop: 1.51, where: "inside" },
  "lift-creak": { gain: 0.5, near: 4, loop: 7.3, where: "inside" },
  "lift-fall": { gain: 0.9, near: 6, loop: 4.1667, where: "inside" },

  build: { gain: 0.3, vary: 0.15 },
  remove: { gain: 0.3, vary: 0.1 },
} satisfies Record<string, Spec>;

export type SoundName = keyof typeof SOUNDS;
/** Seconds from one take to the next, and how long one is. */
const TAKE = 0.6;
/** The margin of a loop, in seconds. */
const MARGIN = 0.1;
/** Sounds further away than this many times `near` aren't played. */
const REACH = 16;
/** What is left of the high notes through a wall, in hertz. */
const MUFFLED = 700;
const OPEN = 20000;

const fileOf = (name: string) => (name === "thunder" ? "thunder-1" : name);
const urlOf = (file: string) => new URL(`./files/${file}.mp3`, import.meta.url).href;

type Options = {
  volume?: number;
  /** Speed, which is also the pitch. */
  rate?: number;
  /** Seconds to wait. */
  delay?: number;
};
type Voice = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode | null;
  held: boolean;
};

const move = (p: AudioParam, to: number, now: number, seconds: number) =>
  p.setTargetAtTime(to, now, seconds / 3);

/** Everything you hear goes through here. Without audio, as in tests, it does nothing. */
export class Sounds {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  /** The last stop before the speakers. */
  private out!: AudioNode;
  private walls!: Record<"outside" | "inside", BiquadFilterNode>;
  private readonly buffers = new Map<string, AudioBuffer | "loading">();
  private readonly loops = new Map<SoundName, Map<unknown, Voice>>();
  private readonly ear = new THREE.Vector3();
  private readonly last = new Map<string, number>();
  private indoors = false;

  /** Starts once the page is used: browsers don't let a page make noise before that. */
  listen() {
    if (typeof AudioContext === "undefined") return () => {};
    const wake = () => {
      if (document.visibilityState === "hidden" || !this.volume) return;
      if (!this.ctx) this.open();
      if (this.ctx!.state !== "running") this.ctx!.resume().catch(() => {});
    };
    const seen = () => {
      if (document.visibilityState === "hidden") this.ctx?.suspend().catch(() => {});
      else if (this.ctx) wake();
    };
    const level = () => {
      if (this.ctx) move(this.master.gain, this.volume, this.ctx.currentTime, 0.1);
      // The switch itself was a press, which may be the first one with sound on.
      if (this.volume && this.ctx?.state !== "running") wake();
    };
    const presses = ["pointerup", "touchend", "keydown"] as const;
    for (const k of presses) window.addEventListener(k, wake, true);
    document.addEventListener("visibilitychange", seen);
    const quiet = ui.subscribe(level);
    return () => {
      for (const k of presses) window.removeEventListener(k, wake, true);
      document.removeEventListener("visibilitychange", seen);
      quiet();
      this.ctx?.close().catch(() => {});
      this.ctx = null;
      this.loops.clear();
      this.buffers.clear();
    };
  }

  private get volume() {
    const { sound, volume } = ui.get();
    // Ears hear loudness in steps of the same ratio, so the slider is squared.
    return sound ? 1.6 * volume * volume : 0;
  }

  private open() {
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    // Keeps a crash on top of rain and engines from clipping.
    const limit = (this.out = ctx.createDynamicsCompressor());
    limit.threshold.value = -12;
    limit.ratio.value = 8;
    this.master.connect(limit).connect(ctx.destination);
    const wall = () => {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = OPEN;
      f.connect(this.master);
      return f;
    };
    this.walls = { outside: wall(), inside: wall() };
    this.walls.inside.frequency.value = MUFFLED;
    this.indoors = false;
    // Short sounds must be there the moment they are needed. Loops load when they start.
    for (const [name, spec] of Object.entries(SOUNDS) as [SoundName, Spec][])
      if (!spec.loop) for (const f of [fileOf(name), ...(spec.also ?? [])]) void this.load(f);
  }

  private async load(file: string) {
    const { ctx } = this;
    if (!ctx || this.buffers.has(file)) return;
    this.buffers.set(file, "loading");
    try {
      const data = await (await fetch(urlOf(file))).arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      if (this.ctx === ctx) this.buffers.set(file, buffer);
    } catch {
      // Silence, then. It stays marked, so that it isn't asked for again every frame.
    }
  }

  /** Whether sound can come out right now. */
  private get on() {
    return !!this.ctx && this.ctx.state === "running" && this.volume > 0;
  }

  private tooFar(spec: Spec, at?: THREE.Vector3) {
    return !!at && at.distanceTo(this.ear) > (spec.near ?? 4) * REACH;
  }

  private connect(spec: Spec, from: AudioNode, at?: THREE.Vector3) {
    const to = spec.where ? this.walls[spec.where] : this.master;
    if (!at) {
      from.connect(to);
      return null;
    }
    const p = this.ctx!.createPanner();
    p.panningModel = "equalpower";
    p.distanceModel = "inverse";
    p.refDistance = spec.near ?? 4;
    p.rolloffFactor = 1.3;
    this.put(p, at);
    from.connect(p).connect(to);
    return p;
  }
  private put(p: PannerNode, { x, y, z }: THREE.Vector3) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  }

  /** Plays a sound once. `at` is its place in the town; without one it is right here. */
  play(
    name: SoundName,
    at?: THREE.Vector3,
    { volume = 1, rate = 1, delay = 0 }: Options = {},
  ): void {
    const spec: Spec = SOUNDS[name];
    if (!this.on || this.tooFar(spec, at)) return;
    const files = [fileOf(name), ...(spec.also ?? [])];
    const buffer = this.buffers.get(files[this.another(name, files.length)]);
    if (!buffer || buffer === "loading") return;
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * (spec.vary ?? 0));
    gain.gain.value = spec.gain * volume;
    const panner = this.connect(spec, source.connect(gain), at);
    const when = ctx.currentTime + delay;
    if (spec.takes) source.start(when, this.another(`${name}#`, spec.takes) * TAKE, TAKE - 0.01);
    else source.start(when);
    source.onended = () => (panner ?? gain).disconnect();
  }

  /** A random one of `n`, but not the same twice in a row. */
  private another(key: string, n: number) {
    if (n < 2) return 0;
    const old = this.last.get(key) ?? 0;
    const next = (old + 1 + Math.floor(Math.random() * (n - 1))) % n;
    this.last.set(key, next);
    return next;
  }

  /**
   * Keeps a loop going. Call it every frame for as long as it should sound; it
   * fades out by itself after that. `key` is what makes the sound, such as a car.
   */
  hold(
    name: SoundName,
    key: unknown,
    at?: THREE.Vector3,
    { volume = 1, rate = 1 }: Options = {},
  ): void {
    const spec: Spec = SOUNDS[name];
    if (!this.on || !spec.loop || volume < 0.004 || this.tooFar(spec, at)) return;
    const ctx = this.ctx!;
    let voices = this.loops.get(name);
    if (!voices) this.loops.set(name, (voices = new Map()));
    let v = voices.get(key);
    if (!v) {
      const buffer = this.buffers.get(fileOf(name));
      if (!buffer) void this.load(fileOf(name));
      if (!buffer || buffer === "loading") return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = MARGIN;
      source.loopEnd = MARGIN + spec.loop;
      source.playbackRate.value = rate;
      gain.gain.value = 0;
      v = { source, gain, panner: this.connect(spec, source.connect(gain), at), held: true };
      // Two cars must not run in step.
      source.start(0, MARGIN + Math.random() * spec.loop);
      voices.set(key, v);
    }
    v.held = true;
    if (v.panner && at) this.put(v.panner, at);
    move(v.gain.gain, spec.gain * volume, ctx.currentTime, 0.2);
    move(v.source.playbackRate, rate, ctx.currentTime, 0.1);
  }

  /** Once a frame, after everything has played its sounds: where the ears are. */
  frame(camera: THREE.Camera, indoors: boolean) {
    const { ctx } = this;
    camera.getWorldPosition(this.ear);
    if (!ctx) return;
    const now = ctx.currentTime;
    const f = camera.getWorldDirection(new THREE.Vector3());
    const u = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
    const { x, y, z } = this.ear;
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = f.x;
      l.forwardY.value = f.y;
      l.forwardZ.value = f.z;
      l.upX.value = u.x;
      l.upY.value = u.y;
      l.upZ.value = u.z;
    } else {
      // Firefox only knows the old way.
      l.setPosition(x, y, z);
      l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
    if (indoors !== this.indoors) {
      this.indoors = indoors;
      move(this.walls.outside.frequency, indoors ? MUFFLED : OPEN, now, 0.4);
      move(this.walls.inside.frequency, indoors ? OPEN : MUFFLED, now, 0.4);
    }
    for (const voices of this.loops.values())
      for (const [key, v] of voices) {
        if (!v.held) {
          voices.delete(key);
          move(v.gain.gain, 0, now, 0.25);
          v.source.stop(now + 0.5);
          v.source.onended = () => (v.panner ?? v.gain).disconnect();
        }
        v.held = false;
      }
  }
}

export const sounds = new Sounds();
