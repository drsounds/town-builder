import { ROAD_TYPES, type RoadType } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import type { StrokeTool } from "@/core/engine/StrokeTool";
import { ui, useStore } from "@/core/store";
import { Choice, Hint, Row, Stepper } from "@/components/controls";
import { streetSettings } from "./settings";

export const LevelRow = () => {
  const level = useStore(ui, (u) => u.level);
  const set = (v: number) => ui.patch({ level: v, underground: v < 0 });
  return (
    <>
      <Row label="Level">
        <Choice
          value={level > 0 ? "sky" : level < 0 ? "under" : "ground"}
          options={[
            ["under", "Tunnel"],
            ["ground", "Ground"],
            ["sky", "Skyroad"],
          ]}
          onChange={(v) => set(v === "sky" ? 7 : v === "under" ? -8 : 0)}
        />
      </Row>
      <Row label="Height">
        <Stepper value={level} min={-30} max={60} step={1} unit=" m" onChange={set} />
      </Row>
    </>
  );
};

export const StreetPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(streetSettings);
  const tool = engine.tool<StrokeTool>("street");
  return (
    <>
      <Row label="Type" stack>
        <Choice
          value={s.type}
          options={(Object.keys(ROAD_TYPES) as RoadType[]).map((t) => [
            t,
            ROAD_TYPES[t].label.split(",")[0],
          ])}
          onChange={(type) => streetSettings.patch({ type })}
        />
      </Row>
      <Row label="Draw" stack>
        <Choice
          value={s.shape}
          options={[
            ["straight", "Straight"],
            ["curve", "Curve"],
            ["free", "Freehand"],
            ["block", "Block"],
          ]}
          onChange={(shape) => {
            tool?.reset();
            streetSettings.patch({ shape });
          }}
        />
      </Row>
      <LevelRow />
      <Hint onDone={tool?.finish}>
        {s.shape === "block"
          ? "Drag a rectangle to get a whole block. It fills with grass."
          : "Drag a street, or tap from point to point. Close a loop and it fills with grass. Change the height between two taps for a ramp."}
      </Hint>
    </>
  );
};
