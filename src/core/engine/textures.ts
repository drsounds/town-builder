import * as THREE from "three";
import { posterTexture } from "./posters";

// Small painted textures, made at start-up: 64 to 128 px, like the tiles the
// games of the early 2000s shipped with. Nothing is downloaded.

type Paint = (c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number) => void;

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const canvas = (w: number, h: number, paint: Paint) => {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  paint(el.getContext("2d")!, w, h, random(w * 31 + h));
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const fill = (
  c: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};

/** Base colour with speckles lighter and darker than it. */
const speckled =
  (base: string, strength: number, dots: number, size = 2): Paint =>
  (c, w, h, rnd) => {
    fill(c, base, 0, 0, w, h);
    for (let i = 0; i < dots; i++) {
      const v = rnd() > 0.5 ? 255 : 0;
      c.fillStyle = `rgba(${v},${v},${v},${rnd() * strength})`;
      c.fillRect(
        Math.floor(rnd() * w),
        Math.floor(rnd() * h),
        1 + Math.floor(rnd() * size),
        1 + Math.floor(rnd() * size),
      );
    }
  };

const asphalt = speckled("#5a5c60", 0.13, 900);

/** Lane markings as fractions of the road's width. */
const road =
  (lines: { at: number; color: string; dashed?: boolean; width?: number }[]): Paint =>
  (c, w, h, rnd) => {
    asphalt(c, w, h, rnd);
    for (const l of lines) {
      const lw = l.width ?? 3;
      for (const [y, lh] of l.dashed ? [[h * 0.2, h * 0.5]] : [[0, h]])
        fill(c, l.color, Math.round(l.at * w - lw / 2), y, lw, lh);
    }
  };

const WHITE = "#dcdcd2";
const YELLOW = "#d9b13b";

const bricks =
  (base: string, mortar: string, bw: number, bh: number): Paint =>
  (c, w, h, rnd) => {
    fill(c, mortar, 0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += bh, r++)
      for (let x = r % 2 ? -bw / 2 : 0; x < w; x += bw) {
        fill(c, base, x, y, bw - 1, bh - 1);
        c.fillStyle = `rgba(0,0,0,${rnd() * 0.18})`;
        c.fillRect(x, y, bw - 1, bh - 1);
      }
  };

const tiled =
  (a: string, b: string, joint: string, size: number): Paint =>
  (c, w, h) => {
    fill(c, joint, 0, 0, w, h);
    for (let y = 0; y < h / size; y++)
      for (let x = 0; x < w / size; x++)
        fill(c, (x + y) % 2 ? a : b, x * size, y * size, size - 1, size - 1);
  };

const PAINTS: Record<string, [number, number, Paint]> = {
  asphalt: [128, 128, asphalt],
  "road-street": [128, 128, road([{ at: 0.5, color: WHITE, dashed: true }])],
  "road-avenue": [
    256,
    128,
    road([
      { at: 0.492, color: YELLOW },
      { at: 0.512, color: YELLOW },
      { at: 0.25, color: WHITE, dashed: true },
      { at: 0.75, color: WHITE, dashed: true },
    ]),
  ],
  "road-alley": [64, 128, speckled("#66645f", 0.16, 700, 3)],
  "road-road": [
    128,
    128,
    road([
      { at: 0.5, color: WHITE, dashed: true },
      { at: 0.04, color: WHITE },
      { at: 0.96, color: WHITE },
    ]),
  ],
  "road-highway": [
    256,
    128,
    road([
      { at: 0.485, color: YELLOW, width: 4 },
      { at: 0.515, color: YELLOW, width: 4 },
      { at: 0.25, color: WHITE, dashed: true },
      { at: 0.75, color: WHITE, dashed: true },
      { at: 0.025, color: WHITE, width: 4 },
      { at: 0.975, color: WHITE, width: 4 },
    ]),
  ],
  crosswalk: [
    64,
    64,
    (c, w, h, rnd) => {
      asphalt(c, w, h, rnd);
      fill(c, WHITE, w * 0.22, 0, w * 0.56, h);
    },
  ],
  sidewalk: [
    64,
    64,
    (c, w, h, rnd) => {
      speckled("#b9b4a9", 0.08, 250)(c, w, h, rnd);
      c.fillStyle = "#98938a";
      for (const k of [0, 32]) {
        c.fillRect(k, 0, 1, h);
        c.fillRect(0, k, w, 1);
      }
    },
  ],
  curb: [32, 32, speckled("#d0ccc2", 0.08, 60)],
  concrete: [64, 64, speckled("#a8a59d", 0.1, 400, 3)],
  rail: [32, 32, speckled("#c3cbce", 0.06, 60)],
  steel: [32, 32, speckled("#a5483a", 0.08, 60)],
  grass: [
    128,
    128,
    (c, w, h, rnd) => {
      speckled("#6a9a45", 0.07, 700, 3)(c, w, h, rnd);
      for (let i = 0; i < 500; i++)
        fill(
          c,
          rnd() > 0.5 ? "#7cae50" : "#578539",
          Math.floor(rnd() * w),
          Math.floor(rnd() * h),
          1,
          2 + Math.floor(rnd() * 2),
        );
    },
  ],
  land: [128, 128, speckled("#a9a36f", 0.09, 1200, 3)],
  paving: [
    64,
    64,
    (c, w, h, rnd) => {
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) {
          fill(c, (x + y) % 2 ? "#c9b294" : "#bda482", x * 16, y * 16, 15, 15);
          c.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`;
          c.fillRect(x * 16, y * 16, 15, 15);
        }
    },
  ],
  walk: [64, 64, bricks("#c48a67", "#a87456", 16, 8)],
  gravel: [64, 64, speckled("#b8a989", 0.25, 900)],
  parking: [
    128,
    128,
    (c, w, h, rnd) => {
      asphalt(c, w, h, rnd);
      for (const x of [0, 80]) fill(c, WHITE, x, 0, 3, h);
    },
  ],
  sand: [64, 64, speckled("#dcc793", 0.09, 500)],
  dirt: [64, 64, speckled("#8b6d4b", 0.14, 500, 3)],
  planks: [
    64,
    64,
    (c, w, h, rnd) => {
      for (let y = 0; y < 8; y++) {
        fill(c, y % 2 ? "#a07a4d" : "#936e43", 0, y * 8, w, 7);
        fill(c, "#6f5231", 0, y * 8 + 7, w, 1);
        fill(c, "rgba(0,0,0,.15)", Math.floor(rnd() * w), y * 8, 1, 7);
      }
    },
  ],
  bank: [64, 64, bricks("#9b948a", "#7c766d", 32, 16)],
  bed: [64, 64, speckled("#6d7a5c", 0.15, 500, 3)],
  tunnel: [
    64,
    64,
    (c, w, h, rnd) => {
      speckled("#8f9296", 0.08, 300)(c, w, h, rnd);
      fill(c, "#c9a53a", 0, h * 0.72, w, 4);
    },
  ],
  lamp: [8, 8, (c, w, h) => fill(c, "#fff3c9", 0, 0, w, h)],
  water: [
    128,
    128,
    (c, w, h, rnd) => {
      fill(c, "#3f83a8", 0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(190,230,240,${0.08 + rnd() * 0.16})`;
        c.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * h), 6 + rnd() * 16, 2);
      }
    },
  ],
  plinth: [32, 32, speckled("#c8c8c8", 0.1, 80)],
  plaster: [64, 64, speckled("#ffffff", 0.05, 200)],
  roof: [
    64,
    64,
    (c, w, h, rnd) => {
      for (let y = 0; y < 8; y++) {
        fill(c, y % 2 ? "#f0f0f0" : "#dcdcdc", 0, y * 8, w, 8);
        for (let x = 0; x < 8; x++)
          fill(c, `rgba(0,0,0,${0.05 + rnd() * 0.12})`, x * 8 + (y % 2) * 4, y * 8, 1, 8);
      }
    },
  ],
};

// Floors and wallpapers, one meter wide, in greys that the room's colour tints.
Object.assign(PAINTS, {
  "floor-parquet": [
    64,
    64,
    (c, w, h, rnd) => {
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++)
          for (let i = 0; i < 4; i++) {
            const v = 205 + Math.floor(rnd() * 45);
            const color = `rgb(${v},${v},${v})`;
            fill(c, "#a9a9a9", x * 16, y * 16, 16, 16);
            if ((x + y) % 2) fill(c, color, x * 16, y * 16 + i * 4, 16, 3.5);
            else fill(c, color, x * 16 + i * 4, y * 16, 3.5, 16);
          }
    },
  ],
  "floor-boards": [
    64,
    64,
    (c, w, _h, rnd) => {
      for (let y = 0; y < 8; y++) {
        const v = 205 + Math.floor(rnd() * 45);
        fill(c, `rgb(${v},${v},${v})`, 0, y * 8, w, 7);
        fill(c, "#8f8f8f", 0, y * 8 + 7, w, 1);
        fill(c, "#9c9c9c", Math.floor(rnd() * w), y * 8, 1, 7);
      }
    },
  ],
  "floor-tiles": [64, 64, tiled("#f4f4f4", "#e6e6e6", "#a8a8a8", 32)],
  "floor-checker": [64, 64, tiled("#ffffff", "#4a4a4a", "#8a8a8a", 32)],
  "floor-carpet": [64, 64, speckled("#e6e6e6", 0.16, 1400)],
  "floor-marble": [
    128,
    128,
    (c, w, h, rnd) => {
      fill(c, "#f6f6f6", 0, 0, w, h);
      c.strokeStyle = "rgba(120,120,130,.28)";
      for (let i = 0; i < 9; i++) {
        c.beginPath();
        let [x, y] = [rnd() * w, rnd() * h];
        c.moveTo(x, y);
        for (let k = 0; k < 5; k++) c.lineTo((x += rnd() * 26 - 6), (y += rnd() * 26 - 10));
        c.stroke();
      }
      fill(c, "#c2c2c2", 0, 0, w, 1);
      fill(c, "#c2c2c2", 0, 0, 1, h);
    },
  ],
  "floor-concrete": [64, 64, speckled("#e2e2e2", 0.1, 400, 3)],
  "paper-plain": [32, 32, speckled("#fafafa", 0.03, 60)],
  "paper-stripes": [
    64,
    64,
    (c, w, h) => {
      for (let x = 0; x < 4; x++) {
        fill(c, "#ffffff", x * 16, 0, 9, h);
        fill(c, "#cfcfcf", x * 16 + 9, 0, 7, h);
      }
    },
  ],
  "paper-panel": [
    64,
    64,
    (c, w, h) => {
      fill(c, "#f6f6f6", 0, 0, w, h);
      for (const y of [4, 36]) {
        c.strokeStyle = "#b9b9b9";
        c.strokeRect(6.5, y + 0.5, w - 13, 24);
        c.strokeStyle = "#ffffff";
        c.strokeRect(7.5, y + 1.5, w - 13, 24);
      }
    },
  ],
  "paper-tiles": [64, 64, tiled("#ffffff", "#f1f1f1", "#b4b4b4", 16)],
  "paper-bricks": [64, 64, bricks("#ededed", "#bdbdbd", 16, 8)],
  "paper-wood": [
    64,
    64,
    (c, _w, h, rnd) => {
      for (let x = 0; x < 8; x++) {
        const v = 210 + Math.floor(rnd() * 40);
        fill(c, `rgb(${v},${v},${v})`, x * 8, 0, 7, h);
        fill(c, "#8f8f8f", x * 8 + 7, 0, 1, h);
      }
    },
  ],
} satisfies typeof PAINTS);

// Facades: one window bay wide, one floor high. `lit` paints the same windows
// as a glow for the night.
type Facade = {
  wall: Paint;
  windows: [number, number, number, number][];
  frame: string;
  glass: string;
  /** Portholes instead of rectangles. */
  round?: boolean;
  glow?: string;
};
const FACADES: Record<string, Facade> = {
  brick: {
    wall: bricks("#f2f2f2", "#c9c9c9", 8, 4),
    windows: [[18, 14, 28, 34]],
    frame: "#f4efe2",
    glass: "#4b6173",
  },
  plaster: {
    wall: speckled("#ffffff", 0.05, 150),
    windows: [
      [10, 14, 18, 36],
      [36, 14, 18, 36],
    ],
    frame: "#8d8578",
    glass: "#51697c",
  },
  office: {
    wall: speckled("#f4f4f4", 0.05, 100),
    windows: [[3, 16, 58, 30]],
    frame: "#6f7478",
    glass: "#3f5a6e",
  },
  glass: {
    wall: speckled("#9fb6c4", 0.04, 60),
    windows: [
      [1, 1, 30, 62],
      [33, 1, 30, 62],
    ],
    frame: "#8899a3",
    glass: "#5f8aa5",
  },
  warehouse: {
    wall: (c, w, h) => {
      for (let x = 0; x < w; x += 8) {
        fill(c, "#ffffff", x, 0, 5, h);
        fill(c, "#d2d2d2", x + 5, 0, 3, h);
      }
    },
    windows: [[8, 8, 48, 12]],
    frame: "#7c8083",
    glass: "#566b78",
  },
  house: {
    wall: (c, w, h) => {
      for (let y = 0; y < h; y += 8) {
        fill(c, "#ffffff", 0, y, w, 7);
        fill(c, "#cfcfcf", 0, y + 7, w, 1);
      }
    },
    windows: [[18, 16, 28, 30]],
    frame: "#ffffff",
    glass: "#4d6677",
  },
  // White panels between unbroken bands of glass.
  futuristic: {
    wall: (c, w, h) => {
      fill(c, "#ffffff", 0, 0, w, h);
      fill(c, "#d5dadd", 0, h - 2, w, 2);
      fill(c, "#e2e6e8", 31, 46, 1, 18);
    },
    windows: [[-4, 10, 72, 36]],
    frame: "#8fa3b0",
    glass: "#3f6d8c",
    glow: "#86b8d0",
  },
  // Riveted plates with portholes.
  retrofuture: {
    wall: (c, w, h, rnd) => {
      speckled("#f4f4f4", 0.06, 120)(c, w, h, rnd);
      fill(c, "#b9b9b9", 0, 0, w, 2);
      fill(c, "#b9b9b9", 0, 0, 2, h);
      for (let k = 6; k < w; k += 10) {
        fill(c, "#9c9c9c", k, 5, 2, 2);
        fill(c, "#9c9c9c", k, h - 5, 2, 2);
      }
    },
    windows: [[19, 19, 28, 28]],
    frame: "#8a7446",
    glass: "#41585c",
    round: true,
    glow: "#ffc15a",
  },
  // Smooth white shell, tall windows with round ends.
  spaceage: {
    wall: speckled("#ffffff", 0.03, 80),
    windows: [
      [8, 12, 18, 40],
      [38, 12, 18, 40],
    ],
    frame: "#d9d2c2",
    glass: "#46707c",
    round: true,
    glow: "#ffd79a",
  },
};

// Cyberpunk walls: four bays by four floors, so that windows, pipes and the
// few lit rooms don't repeat on every floor.
const NEON_ROOMS = ["#ff4fb0", "#35e6ff", "#ffb347", "#ffe9b0", "#9a6bff"];
const cyber =
  (glow: boolean): Paint =>
  (c, w, h) => {
    const rnd = random(77);
    fill(c, glow ? "#000" : "#e4e4e4", 0, 0, w, h);
    const s = w / 4;
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const [a, b, lit, hue, pipe] = [rnd(), rnd(), rnd(), rnd(), rnd()];
        const [px, py] = [x * s, y * s];
        const wide = a > 0.45;
        const [wx, wy, ww, wh] = wide
          ? [px + 3, py + 8, s - 6, s - 16]
          : [px + 5, py + 7, 9, s - 13];
        if (!glow) {
          fill(c, b > 0.5 ? "#c4c4c4" : "#d6d6d6", px, py, s, s);
          fill(c, "#8c8c8c", px, py + s - 2, s, 2);
          fill(c, "#8c8c8c", px, py, 1, s);
          fill(c, "#6e6e6e", wx - 1, wy - 1, ww + 2, wh + 2);
          fill(c, lit > 0.55 ? "#9db4c4" : "#3b4450", wx, wy, ww, wh);
          if (wide) fill(c, "#6e6e6e", px + s / 2, wy, 1, wh);
          if (!wide) {
            fill(c, "#a0a0a0", px + 18, py + 14, 10, 8);
            fill(c, "#6a6a6a", px + 20, py + 16, 6, 4);
          }
          if (pipe > 0.65) fill(c, "#8a7f78", px + s - 4, 0, 3, h);
        } else if (lit > 0.55) {
          fill(c, NEON_ROOMS[Math.floor(hue * NEON_ROOMS.length)], wx, wy, ww, wh);
          if (wide) fill(c, "#000", px + s / 2, wy, 1, wh);
        }
      }
  };
// Neon noir walls: dark ribbons of glass all along each floor, four bays by
// four floors, with about half of the rooms lit and lamps in their ceilings.
const ROOM_LIGHT = ["#ffcf7d", "#ffdc9c", "#f2b55c", "#dfe6c8"];
const ribbon =
  (glow: boolean): Paint =>
  (c, w, h) => {
    const rnd = random(41);
    const s = w / 4;
    fill(c, glow ? "#000" : "#dcdcdc", 0, 0, w, h);
    for (let y = 0; y < 4; y++) {
      const py = y * s;
      if (!glow) {
        fill(c, "#a8a8a8", 0, py + s - 2, w, 2);
        fill(c, "#f2f2f2", 0, py, w, 1);
        fill(c, "#4a5058", 0, py + 7, w, s - 15);
      }
      let lit = rnd() > 0.5;
      for (let x = 0; x < 12; x++) {
        // Rooms are a few panes wide.
        if (rnd() > 0.6) lit = rnd() > 0.45;
        const px = (x * w) / 12;
        const pane = w / 12 - 1;
        const tone = ROOM_LIGHT[Math.floor(rnd() * ROOM_LIGHT.length)];
        if (!glow) fill(c, lit ? "#8f9a9c" : "#2c3540", px + 1, py + 8, pane, s - 17);
        else if (lit) {
          fill(c, tone, px + 1, py + 8, pane, s - 17);
          fill(c, "rgba(70,40,10,.45)", px + 1, py + s - 15, pane, 6);
          if (rnd() > 0.6) fill(c, "#fffbe8", px + 2, py + 10, pane - 2, 1);
        }
      }
    }
  };
/** Bright along the middle, for the shine around a neon tube. */
const shine: Paint = (c, w, h) => {
  for (let y = 0; y < h; y++) {
    const k = 1 - Math.abs((y + 0.5) / h - 0.5) * 2;
    const v = Math.round(255 * k ** 2.6);
    fill(c, `rgb(${v},${v},${v})`, 0, y, w, 1);
  }
};
/** A board of made-up glyphs, tinted by the building's light colour. */
const neonSign: Paint = (c, w, h, rnd) => {
  fill(c, "#1c1c22", 0, 0, w, h);
  fill(c, "#ffffff", 2, 2, w - 4, 2);
  fill(c, "#ffffff", 2, h - 4, w - 4, 2);
  fill(c, "#ffffff", 2, 2, 2, h - 4);
  fill(c, "#ffffff", w - 4, 2, 2, h - 4);
  for (let y = 9; y + 20 < h; y += 24) {
    for (let i = 0; i < 3; i++) fill(c, "#ffffff", 8, y + i * 8, w - 16, rnd() > 0.35 ? 3 : 0);
    for (let i = 0; i < 3; i++)
      if (rnd() > 0.3) fill(c, "#ffffff", 8 + i * ((w - 19) / 2), y + (rnd() > 0.5 ? 8 : 0), 3, 11);
  }
};

/** Traces a window: a rectangle, or one with fully round ends. */
const pane = (
  c: CanvasRenderingContext2D,
  color: string,
  round: boolean | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) => {
  if (!round) return fill(c, color, x, y, w, h);
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(w, h) / 2);
  c.fill();
};
const facade =
  (f: Facade): Paint =>
  (c, w, h, rnd) => {
    f.wall(c, w, h, rnd);
    for (const [x, y, ww, hh] of f.windows) {
      pane(c, f.frame, f.round, x - 2, y - 2, ww + 4, hh + 4);
      pane(c, f.glass, f.round, x, y, ww, hh);
      if (f.round) {
        pane(c, "rgba(255,255,255,.25)", true, x + ww * 0.2, y + hh * 0.15, ww * 0.3, hh * 0.4);
        continue;
      }
      c.fillStyle = "rgba(255,255,255,.22)";
      c.beginPath();
      c.moveTo(x, y + hh * 0.6);
      c.lineTo(x + ww * 0.6, y);
      c.lineTo(x + ww * 0.85, y);
      c.lineTo(x, y + hh * 0.85);
      c.fill();
      if (ww < 40) fill(c, f.frame, x + ww / 2 - 1, y, 2, hh);
    }
  };
const facadeGlow =
  (f: Facade): Paint =>
  (c, w, h) => {
    fill(c, "#000", 0, 0, w, h);
    for (const [x, y, ww, hh] of f.windows) pane(c, f.glow ?? "#ffcf7a", f.round, x, y, ww, hh);
  };
const shop: Paint = (c, w, h) => {
  fill(c, "#ffffff", 0, 0, w, h);
  fill(c, "#2f3a42", 6, 22, w - 42, h - 30);
  fill(c, "#7fa0b0", 9, 25, w - 48, h - 36);
  fill(c, "#2f3a42", w - 30, 22, 24, h - 22);
  fill(c, "#6b8c9c", w - 27, 25, 18, h - 34);
  for (let x = 0; x < w; x += 16) {
    fill(c, x % 32 ? "#f3ede0" : "#c94f3d", x, 8, 16, 14);
  }
};
const shopGlow: Paint = (c, w, h) => {
  fill(c, "#000", 0, 0, w, h);
  fill(c, "#ffe2a8", 9, 25, w - 48, h - 36);
  fill(c, "#d9b878", w - 27, 25, 18, h - 34);
};

export const makeTexture = (key: string): THREE.Texture | null => {
  if (/^(art|neon):/.test(key)) return posterTexture(key);
  if (key === "shopfront") return canvas(128, 64, shop);
  if (key === "facade-cyberpunk") return canvas(128, 128, cyber(false));
  if (key === "facade-neonoir") return canvas(192, 192, ribbon(false));
  if (key === "glow") return canvas(4, 64, shine);
  if (key === "neon-sign") return canvas(32, 128, neonSign);
  const f = key.startsWith("facade-") ? FACADES[key.slice(7)] : undefined;
  if (f) return canvas(64, 64, facade(f));
  const p = PAINTS[key];
  return p ? canvas(...p) : null;
};

export const makeGlow = (key: string): THREE.Texture | null => {
  if (key === "shopfront") return canvas(128, 64, shopGlow);
  if (key === "facade-cyberpunk") return canvas(128, 128, cyber(true));
  if (key === "facade-neonoir") return canvas(192, 192, ribbon(true));
  const f = key.startsWith("facade-") ? FACADES[key.slice(7)] : undefined;
  return f ? canvas(64, 64, facadeGlow(f)) : null;
};
