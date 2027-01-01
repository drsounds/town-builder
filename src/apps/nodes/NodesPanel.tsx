import { Import } from "lucide-react";
import { Button, Choice, Hint, Row, Swatches } from "@/components/controls";
import type { ShapeKind } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { SHAPES } from "@/core/geometry/objects";
import { useStore } from "@/core/store";
import { pickFile } from "@/lib/files";
import { openFile } from "@/lib/townActions";
import { nodeSettings, type NodeKind } from "./settings";

export const SHAPE_COLORS = [
  "#d08a4a",
  "#c8342b",
  "#2f63b8",
  "#3f8f56",
  "#e6c229",
  "#e9e9e4",
  "#5a5f66",
];

export const NodesPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(nodeSettings);
  const shape = s.kind in SHAPES;
  return (
    <>
      <Row label="Nodes" stack>
        <Choice<NodeKind>
          value={s.kind}
          options={[
            ["empty", "Empty node"],
            ["player-spawn", "Player spawn"],
            ["car-spawn", "Car spawn"],
          ]}
          onChange={(kind) => nodeSettings.patch({ kind })}
        />
      </Row>
      <Row label="Shapes" stack>
        <Choice<NodeKind>
          value={s.kind}
          options={(Object.keys(SHAPES) as ShapeKind[]).map((k) => [k, SHAPES[k].label])}
          onChange={(kind) => nodeSettings.patch({ kind })}
        />
      </Row>
      {shape && (
        <Row label="Colour">
          <Swatches
            value={s.color}
            colors={SHAPE_COLORS}
            onChange={(color) => nodeSettings.patch({ color })}
            label="Shape colour"
          />
        </Row>
      )}
      <Button
        icon={Import}
        onClick={async () => {
          const f = await pickFile(".glb,.zip");
          if (f) await openFile(engine, f, "model");
        }}
      >
        Import .glb model
      </Button>
      <Hint>
        Tap to place. Objects snap to street corners, edges and the grid, and you can give each an
        id and properties.
      </Hint>
    </>
  );
};
