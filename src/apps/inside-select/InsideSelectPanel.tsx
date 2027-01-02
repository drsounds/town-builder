import { Copy, Sparkles, Trash2 } from "lucide-react";
import { Button, Hint, Row } from "@/components/controls";
import { FinishFields } from "@/apps/room/FinishFields";
import { copyLevel } from "@/core/doc/insideOps";
import type { Building } from "@/core/doc/types";
import { storeysOf } from "@/core/geometry/buildings";
import { DEFAULT_FINISH, emptyInterior } from "@/core/geometry/interior";
import { town, ui, useStore } from "@/core/store";
import { editOpen, furnish, isBare } from "./actions";

/** The floor as a whole, while nothing on it is picked. */
export const InsideSelectPanel = () => {
  const doc = useStore(town);
  const inside = useStore(ui, (u) => u.inside);
  const b = doc.objects.find((o): o is Building => o.id === inside?.id && o.type === "building");
  if (!b || !inside) return null;
  const { level } = inside;
  const i = b.interior;
  const floors = storeysOf(b).length;
  const empty = isBare(b);
  const change = (f: (k: Building) => void) =>
    town.edit((d) => {
      const k = d.objects.find((o) => o.id === b.id);
      if (k?.type === "building") f(k);
    });
  const used =
    !!i &&
    [i.rooms, i.walls, i.openings, i.items, i.posters].some((l) =>
      l.some((p) => p.level === level),
    );
  return (
    <>
      <Hint>
        Tap anything to edit it. The other tools add rooms, doors, stairs, pools, furniture and
        signs.
      </Hint>
      {empty && (
        <div className="py-2">
          <Button icon={Sparkles} onClick={() => furnish(b)}>
            Start with a furnished layout
          </Button>
        </div>
      )}
      {used && level + 1 < floors && (
        <div className="flex gap-2 py-2">
          {level + 1 < floors && (
            <Button
              icon={Copy}
              onClick={() => {
                change((k) => copyLevel(k, level, level + 1));
                ui.patch({ inside: { id: b.id, level: level + 1 } });
              }}
            >
              Copy to the floor above
            </Button>
          )}
          <Button
            icon={Copy}
            onClick={() =>
              change((k) => {
                for (let to = level + 1; to < floors; to++) copyLevel(k, level, to);
              })
            }
          >
            Copy to all floors above
          </Button>
        </div>
      )}
      <Row label="Outside the rooms on this floor" stack>
        <FinishFields
          value={i?.base[level] ?? DEFAULT_FINISH}
          onChange={(part) =>
            editOpen((k) => void (k.base[level] = { ...DEFAULT_FINISH, ...k.base[level], ...part }))
          }
        />
      </Row>
      {!empty && (
        <div className="py-2">
          <Button
            icon={Trash2}
            danger
            onClick={() => change((k) => void (k.interior = emptyInterior()))}
          >
            Remove everything inside
          </Button>
        </div>
      )}
    </>
  );
};
