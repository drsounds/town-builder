import type { Jetty } from "@/core/doc/types";
import { kept } from "@/core/kept";

export type JettyLook = Pick<Jetty, "width" | "height" | "ladders" | "stairs">;

export const jettySettings = kept<JettyLook & { shape: "straight" | "curve" }>("jetty", {
  shape: "straight",
  width: 2.4,
  height: 0.6,
  ladders: 2,
  stairs: "end",
});
