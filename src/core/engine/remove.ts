import { PART_LISTS } from "../doc/types";
import { removeEdge, removeNode } from "../doc/roadOps";
import { town, ui, type Selection } from "../store";

export const removeSelection = (s: Selection) => {
  if (!s) return;
  town.edit((d) => {
    const without = <T extends { id: string }>(list: T[]) => {
      const i = list.findIndex((o) => o.id === s.id);
      if (i >= 0) list.splice(i, 1);
    };
    if (s.kind === "inside") {
      const b = d.objects.find((o) => o.id === ui.get().inside?.id);
      if (b?.type === "building" && b.interior)
        for (const list of PART_LISTS) without<{ id: string }>(b.interior[list]);
    } else if (s.kind === "object") without(d.objects);
    else if (s.kind === "walk") without(d.walks);
    else if (s.kind === "water") without(d.waters);
    else if (s.kind === "jetty") without(d.jetties);
    else if (s.kind === "edge") removeEdge(d, s.id);
    else removeNode(d, s.id);
  });
  ui.patch({ selection: null });
};
