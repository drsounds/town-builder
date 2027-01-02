import { ArrowLeft, ChevronDown, ChevronUp, PanelBottom, PanelTop, Sparkles } from "lucide-react";
import { furnish, isBare } from "@/apps/inside-select/actions";
import type { Building } from "@/core/doc/types";
import { basementsOf, storeysOf } from "@/core/geometry/buildings";
import { leaveInside, town, ui, useStore } from "@/core/store";

const pill =
  "ui-surface-strong ui-line-2 ui-ink pointer-events-auto flex h-11 shrink-0 items-center rounded-full border backdrop-blur-md";

/** While modelling inside: back to the town, which floor shows, and how high its walls are. */
export const InsideBar = () => {
  const inside = useStore(ui, (u) => u.inside);
  const low = useStore(ui, (u) => u.lowWalls);
  const doc = useStore(town);
  const b = doc.objects.find((o): o is Building => o.id === inside?.id && o.type === "building");
  if (!inside || !b) return null;
  const floors = storeysOf(b).length;
  const { level } = inside;
  const go = (to: number) => ui.patch({ inside: { id: b.id, level: to }, selection: null });
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={`${pill} gap-1.5 px-3 text-[16px] md:px-3.5`}
        onClick={leaveInside}
      >
        <ArrowLeft className="h-5 w-5" /> Town
      </button>
      <div className={`${pill} px-1`}>
        <button
          type="button"
          className="p-2.5 disabled:opacity-35"
          aria-label="Floor below"
          disabled={level <= -basementsOf(b)}
          onClick={() => go(level - 1)}
        >
          <ChevronDown className="h-5 w-5" />
        </button>
        <span className="text-[16px] whitespace-nowrap tabular-nums">
          {level < 0 ? (
            <>
              <span className="md:hidden">B{-level}</span>
              <span className="max-md:hidden">
                Basement{basementsOf(b) > 1 ? ` ${-level}` : ""}
              </span>
            </>
          ) : (
            <>
              <span className="max-md:sr-only">Floor </span>
              {level + 1} of {floors}
            </>
          )}
        </span>
        <button
          type="button"
          className="p-2.5 disabled:opacity-35"
          aria-label="Floor above"
          disabled={level + 1 >= floors}
          onClick={() => go(level + 1)}
        >
          <ChevronUp className="h-5 w-5" />
        </button>
      </div>
      <button
        type="button"
        aria-label={low ? "Full walls" : "Low walls"}
        className={`${pill} gap-1.5 px-3 text-[16px] md:px-3.5`}
        onClick={() => ui.patch({ lowWalls: !low })}
      >
        {low ? <PanelTop className="h-5 w-5" /> : <PanelBottom className="h-5 w-5" />}
        <span className="max-md:hidden">{low ? "Full walls" : "Low walls"}</span>
      </button>
      {isBare(b) && (
        <button
          type="button"
          className={`${pill} gap-1.5 px-3.5 text-[16px] md:hidden`}
          onClick={() => furnish(b)}
        >
          <Sparkles className="h-5 w-5" /> Furnished layout
        </button>
      )}
    </div>
  );
};
