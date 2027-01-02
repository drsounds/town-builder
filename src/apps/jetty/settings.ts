import type { Jetty } from "@/core/doc/types";
import { Store } from "@/core/store";

export type JettyLook = Pick<Jetty, "width" | "height" | "ladders" | "stairs">;

export const jettySettings = new Store<JettyLook & { shape: "straight" | "curve" }>({
  shape: "straight",
  width: 2.4,
  height: 0.6,
  ladders: 2,
  stairs: "end",
});
