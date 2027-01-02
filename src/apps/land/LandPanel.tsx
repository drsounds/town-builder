import { Waves } from "lucide-react";
import { Button, Choice, Hint, Row, Slider } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import { town, useStore } from "@/core/store";
import { newWaterTown } from "@/lib/townActions";
import type { LandTool } from "./LandTool";
import { landSettings } from "./settings";

const HINTS = {
  brush: "Hold and sweep, or tap for a small piece.",
  coast: "Draw the coastline in one stroke.",
  block: "Drag from corner to corner.",
  polygon: "Tap the corners, then the first one again.",
};

export const LandPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(landSettings);
  const dry = useStore(town, (d) => !d.land);
  const tool = engine.tool<LandTool>("land");
  if (dry)
    return (
      <>
        <p className="ui-ink-muted py-2 text-[15px] leading-snug">
          This town is on dry land already. Start one that is all water to draw the land yourself.
        </p>
        <Button icon={Waves} onClick={() => newWaterTown(engine)}>
          New water town
        </Button>
      </>
    );
  return (
    <>
      <Row label="Make" stack>
        <Choice
          value={s.make}
          options={[
            ["land", "Land"],
            ["water", "Water"],
          ]}
          onChange={(make) => landSettings.patch({ make })}
        />
      </Row>
      <Row label="Draw" stack>
        <Choice
          value={s.shape}
          options={[
            ["brush", "Brush"],
            ["coast", "Coastline"],
            ["block", "Rectangle"],
            ["polygon", "Outline"],
          ]}
          onChange={(shape) => {
            tool?.reset();
            landSettings.patch({ shape });
          }}
        />
      </Row>
      {s.shape === "brush" && (
        <Row label="Size">
          <Slider
            value={s.width}
            min={10}
            max={300}
            step={5}
            unit=" m"
            onChange={(width) => landSettings.patch({ width })}
          />
        </Row>
      )}
      <Hint onDone={s.shape === "polygon" ? tool?.finish : undefined}>{HINTS[s.shape]}</Hint>
    </>
  );
};
