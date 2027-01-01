import { Choice, Hint, Row, Slider } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import type { StrokeTool } from "@/core/engine/StrokeTool";
import { useStore } from "@/core/store";
import { isRiver, waterSettings } from "./settings";

export const WaterPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(waterSettings);
  const tool = engine.tool<StrokeTool>("water");
  return (
    <>
      <Row label="Draw" stack>
        <Choice
          value={s.shape}
          options={[
            ["river-free", "River"],
            ["river", "Canal"],
            ["river-curve", "Curved canal"],
            ["pond", "Pond"],
            ["basin", "Basin"],
            ["polygon", "Outline"],
          ]}
          onChange={(shape) => {
            tool?.reset();
            waterSettings.patch({ shape });
          }}
        />
      </Row>
      {isRiver(s.shape) && (
        <Row label="Width">
          <Slider
            value={s.width}
            min={3}
            max={80}
            step={1}
            unit=" m"
            onChange={(width) => waterSettings.patch({ width })}
          />
        </Row>
      )}
      <Row label="Below bank">
        <Slider
          value={s.drop}
          min={0.2}
          max={10}
          step={0.2}
          unit=" m"
          onChange={(drop) => waterSettings.patch({ drop })}
        />
      </Row>
      <Hint onDone={tool?.finish}>
        {s.shape === "pond"
          ? "Draw the shore in one stroke."
          : s.shape === "polygon"
            ? "Tap the corners, then the first one again."
            : "Streets that cross the water turn into bridges."}
      </Hint>
    </>
  );
};
