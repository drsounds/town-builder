import { Choice, Hint, Row, Toggle } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import { useStore } from "@/core/store";
import { BuildingFields } from "./BuildingFields";
import type { BuildingTool } from "./BuildingTool";
import { buildingSettings, pickStyle } from "./settings";

export const BuildingPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(buildingSettings);
  const tool = engine.tool<BuildingTool>("building");
  return (
    <>
      <Row label="Outline">
        <Choice
          value={s.outline}
          options={[
            ["rect", "Box"],
            ["polygon", "Free"],
          ]}
          onChange={(outline) => {
            tool?.reset();
            buildingSettings.patch({ outline });
          }}
        />
      </Row>
      <BuildingFields value={s} onChange={buildingSettings.patch} onStyle={pickStyle} />
      <Toggle
        label="Vary each building"
        value={s.vary}
        onChange={(vary) => buildingSettings.patch({ vary })}
      />
      <Hint onDone={s.outline === "polygon" ? tool?.finish : undefined}>
        {s.outline === "rect"
          ? "Drag from corner to corner, or tap for a ready-made one. It lines up with the street."
          : "Tap each corner, then the first one again."}
      </Hint>
    </>
  );
};
