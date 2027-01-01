import { Choice, Hint, Row, Slider } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import type { StrokeTool } from "@/core/engine/StrokeTool";
import { useStore } from "@/core/store";
import { walkwaySettings } from "./settings";

export const WalkwayPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(walkwaySettings);
  const tool = engine.tool<StrokeTool>("walkway");
  return (
    <>
      <Row label="Draw" stack>
        <Choice
          value={s.shape}
          options={[
            ["free", "Freehand"],
            ["straight", "Straight"],
            ["curve", "Curve"],
          ]}
          onChange={(shape) => {
            tool?.reset();
            walkwaySettings.patch({ shape });
          }}
        />
      </Row>
      <Row label="Surface" stack>
        <Choice
          value={s.surface}
          options={[
            ["paving", "Brick"],
            ["gravel", "Gravel"],
            ["planks", "Planks"],
          ]}
          onChange={(surface) => walkwaySettings.patch({ surface })}
        />
      </Row>
      <Row label="Width">
        <Slider
          value={s.width}
          min={1}
          max={10}
          step={0.2}
          unit=" m"
          onChange={(width) => walkwaySettings.patch({ width })}
        />
      </Row>
      <Hint onDone={tool?.finish}>
        Paths lie on the grass and follow its slope. Over water they become footbridges.
      </Hint>
    </>
  );
};
