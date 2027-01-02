import { AlignEndHorizontal } from "lucide-react";
import { Button, Choice, Hint, Row, Toggle } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import { alignBuildings } from "@/core/doc/alignOps";
import { townSidewalks } from "@/core/geometry/sidewalks";
import { toast, town, useStore } from "@/core/store";
import { BuildingFields } from "./BuildingFields";
import type { BuildingTool } from "./BuildingTool";
import { buildingSettings, pickStyle } from "./settings";

export const BuildingPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(buildingSettings);
  const tool = engine.tool<BuildingTool>("building");
  const alignAll = () => {
    let count = 0;
    const lines = townSidewalks(town.get());
    town.edit((d) => void (count = alignBuildings(d, lines)));
    toast(
      count
        ? `${count} ${count === 1 ? "building" : "buildings"} moved to the sidewalk`
        : "Every building near a street is already in line.",
    );
  };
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
      <div className="py-2">
        <Button icon={AlignEndHorizontal} onClick={alignAll}>
          Align all with sidewalks
        </Button>
      </div>
      <Hint onDone={s.outline === "polygon" ? tool?.finish : undefined}>
        {s.outline === "rect"
          ? "Drag from corner to corner, or tap for a ready-made one. It lines up with the sidewalk."
          : "Tap each corner, then the first one again."}
      </Hint>
    </>
  );
};
