import { PALETTES, randomLook, type BuildingLook } from "@/core/doc/objectOps";
import type { BuildingStyle } from "@/core/doc/types";
import { Store } from "@/core/store";

export const buildingSettings = new Store<
  BuildingLook & { vary: boolean; outline: "rect" | "polygon" }
>({
  style: "brick",
  floors: 4,
  roof: "flat",
  shop: true,
  color: PALETTES.brick.walls[0],
  roofColor: PALETTES.brick.roofs[0],
  vary: true,
  outline: "rect",
});

export const pickStyle = (style: BuildingStyle) =>
  buildingSettings.patch(randomLook(style, Math.random));
/** With "Vary" on, the next building gets another colour and height of the same style. */
export const nextLook = () => {
  const s = buildingSettings.get();
  if (!s.vary) return;
  const { color, roofColor, floors } = randomLook(s.style, Math.random);
  buildingSettings.patch({ color, roofColor, floors });
};
