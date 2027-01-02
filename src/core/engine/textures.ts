import * as THREE from "three";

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

// Facades: one window bay wide, one floor high. `lit` paints the same windows
// as a glow for the night.
type Facade = {
  wall: Paint;
  windows: [number, number, number, number][];
  frame: string;
  glass: string;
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
};

const facade =
  (f: Facade): Paint =>
  (c, w, h, rnd) => {
    f.wall(c, w, h, rnd);
    for (const [x, y, ww, hh] of f.windows) {
      fill(c, f.frame, x - 2, y - 2, ww + 4, hh + 4);
      fill(c, f.glass, x, y, ww, hh);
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
    for (const [x, y, ww, hh] of f.windows) fill(c, "#ffcf7a", x, y, ww, hh);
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
  if (key === "shopfront") return canvas(128, 64, shop);
  const f = key.startsWith("facade-") ? FACADES[key.slice(7)] : undefined;
  if (f) return canvas(64, 64, facade(f));
  const p = PAINTS[key];
  return p ? canvas(...p) : null;
};

export const makeGlow = (key: string): THREE.Texture | null => {
  if (key === "shopfront") return canvas(128, 64, shopGlow);
  const f = key.startsWith("facade-") ? FACADES[key.slice(7)] : undefined;
  return f ? canvas(64, 64, facadeGlow(f)) : null;
};
