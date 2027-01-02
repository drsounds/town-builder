import { kept } from "@/core/kept";
import { FURNITURE } from "@/core/geometry/furniture";
import type { PoolShape } from "@/core/geometry/pool";

export const poolSettings = kept<{
  draw: "pool" | "board" | "hall";
  shape: PoolShape;
  depth: number;
  color: string;
  board: string;
  floors: number;
}>("pool", {
  draw: "pool",
  shape: "rect",
  depth: 2,
  color: "#bfe3e6",
  board: "springboard",
  floors: 1,
});
export const POOL_COLORS = ["#bfe3e6", "#5fb3c4", "#2f6f9e", "#e6efe9", "#8fc7a4", "#e7b8a2"];
/** What people jump from. */
export const BOARDS = Object.entries(FURNITURE)
  .filter(([, d]) => d.poolside)
  .map(([kind, d]): [string, string] => [kind, d.label]);
