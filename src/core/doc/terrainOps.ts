import { GROUND_TOLERANCE, TERRAIN_STEP, type TownDoc } from "./types";

export type Brush = {
  x: number;
  z: number;
  radius: number;
  /** 0 soft .. 1 flat top with steep sides */ hardness: number;
};
export type Shape = "raise" | "lower" | "flatten" | "smooth";

const weight = (b: Brush, x: number, z: number) => {
  const d = Math.hypot(x - b.x, z - b.z) / b.radius;
  if (d >= 1) return 0;
  const core = b.hardness * 0.95;
  const t = d <= core ? 1 : 1 - (d - core) / (1 - core);
  return t * t * (3 - 2 * t);
};

/**
 * Moves the ground and the streets on it. Skyroads and tunnels move along, so
 * they keep their height above or below the ground.
 */
export const sculpt = (
  doc: TownDoc,
  brush: Brush,
  shape: Shape,
  amount: number,
  /** Ground height before the stroke step. */
  heightAt: (x: number, z: number) => number,
  /** For "flatten": the height to level to. */
  level = 0,
) => {
  const near: number[] = [];
  const target = (h: number, w: number) => {
    if (shape === "raise") return h + amount * w;
    if (shape === "lower") return h - amount * w;
    const goal =
      shape === "flatten" ? level : near.length ? near.reduce((s, v) => s + v, 0) / near.length : h;
    return h + (goal - h) * Math.min(1, w * 0.5);
  };
  const r = Math.ceil(brush.radius / TERRAIN_STEP) + 1;
  const i0 = Math.round(brush.x / TERRAIN_STEP);
  const j0 = Math.round(brush.z / TERRAIN_STEP);
  const cells: [string, number, number][] = [];
  for (let i = i0 - r; i <= i0 + r; i++)
    for (let j = j0 - r; j <= j0 + r; j++) {
      const [x, z] = [i * TERRAIN_STEP, j * TERRAIN_STEP];
      if (Math.hypot(x - brush.x, z - brush.z) > brush.radius + TERRAIN_STEP) continue;
      cells.push([`${i},${j}`, heightAt(x, z), weight(brush, x, z)]);
    }
  const nodes = Object.values(doc.nodes).filter((n) => weight(brush, n.x, n.z) > 0);
  if (shape === "smooth") {
    for (const c of cells) if (c[2] > 0) near.push(c[1]);
    for (const n of nodes) near.push(n.g);
  }
  for (const [k, h, w] of cells) doc.terrain[k] = round(target(h, w));
  for (const n of nodes) {
    const g = round(target(n.g, weight(brush, n.x, n.z)));
    n.y = round(n.y + g - n.g);
    n.g = g;
  }
};

const round = (v: number) => Math.round(v * 100) / 100;

/** Sets a street corner's height. On the ground the ground comes along. */
export const setNodeHeight = (doc: TownDoc, id: string, y: number) => {
  const n = doc.nodes[id];
  if (!n) return;
  if (Math.abs(n.y - n.g) <= GROUND_TOLERANCE) n.g = round(y);
  n.y = round(y);
};
