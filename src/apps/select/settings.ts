import { Store } from "@/core/store";

/** How the selected object is handled: by dragging it, or with 3D handles. */
export const gizmoMode = new Store<"drag" | "translate" | "rotate" | "scale">("drag");
