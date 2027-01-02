import { PALETTES, randomLook, type BuildingLook } from "@/core/doc/objectOps";
import type { BuildingStyle } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const buildingSettings = kept<BuildingLook & { vary: boolean; outline: "rect" | "polygon" }>(
  "building",
  {
    style: "brick",
    form: "block",
    floors: 4,
    basements: 1,
    roof: "flat",
    shop: true,
    color: PALETTES.brick.walls[0],
    roofColor: PALETTES.brick.roofs[0],
    accent: "#35e0ff",
    accent2: "",
    neon: "usual",
    vary: true,
    outline: "rect",
  },
);

export const pickStyle = (style: BuildingStyle) =>
  buildingSettings.patch(randomLook(style, Math.random));
/** With "Vary" on, the next building gets another colour and height of the same style. */
export const nextLook = () => {
  const s = buildingSettings.get();
  if (!s.vary) return;
  const { color, roofColor, accent, floors } = randomLook(s.style, Math.random);
  buildingSettings.patch({ color, roofColor, accent, floors });
};
