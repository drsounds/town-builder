import type { Poster, PosterDesign } from "@/core/doc/types";
import { kept } from "@/core/kept";

export type PosterLook = Pick<Poster, "design" | "text" | "color" | "ink" | "w" | "h" | "image">;
export const DESIGNS: Record<PosterDesign, { label: string; look: Omit<PosterLook, "design"> }> = {
  text: { label: "Sign", look: { text: "OPEN", color: "#2c5b93", ink: "#ffffff", w: 1.2, h: 0.5 } },
  neon: { label: "Neon", look: { text: "CAFÉ", color: "#ff4fb0", ink: "#35e6ff", w: 1.8, h: 0.7 } },
  exit: { label: "Exit", look: { text: "EXIT", color: "#16804a", ink: "#ffffff", w: 0.8, h: 0.3 } },
  arrow: { label: "Arrow", look: { text: "", color: "#3b4046", ink: "#ffd23f", w: 0.6, h: 0.6 } },
  film: {
    label: "Film poster",
    look: { text: "THE TOWN", color: "#b5483a", ink: "#ffd9a0", w: 0.8, h: 1.2 },
  },
  sunset: { label: "Sunset", look: { text: "", color: "#274a72", ink: "#ffffff", w: 1.2, h: 0.8 } },
  mountain: {
    label: "Mountains",
    look: { text: "", color: "#587a92", ink: "#ffffff", w: 0.8, h: 1.1 },
  },
  abstract: {
    label: "Abstract",
    look: { text: "", color: "#c8432f", ink: "#1d1d1d", w: 1, h: 1.2 },
  },
  portrait: {
    label: "Portrait",
    look: { text: "", color: "#6d7f5c", ink: "#ffffff", w: 0.7, h: 0.9 },
  },
  map: { label: "Map", look: { text: "TOWN MAP", color: "#2c5b93", ink: "#ffffff", w: 1, h: 1.2 } },
  picture: {
    label: "Own picture",
    look: { text: "", color: "#e6e2d8", ink: "#3b4046", w: 1, h: 0.75 },
  },
};

export const posterSettings = kept<PosterLook & { outside: boolean }>("poster", {
  design: "text",
  ...DESIGNS.text.look,
  outside: false,
});
