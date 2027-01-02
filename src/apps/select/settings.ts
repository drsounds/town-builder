import { kept } from "@/core/kept";

/** How the selected object is handled: by dragging it, or with 3D handles. */
export const gizmoMode = kept<"drag" | "translate" | "rotate" | "scale">("select", "drag");
