import { Choice, Hint, Row, Stepper, Swatches } from "@/components/controls";
import { useStore } from "@/core/store";
import { STAIR_COLORS, stairsSettings } from "./settings";

export const StairsPanel = () => {
  const s = useStore(stairsSettings);
  return (
    <>
      <Row label="Kind" stack>
        <Choice
          value={s.kind}
          options={[
            ["straight", "Straight"],
            ["turn", "Two flights"],
            ["spiral", "Spiral"],
            ["lift", "Elevator"],
            ["well", "Stairwell"],
          ]}
          onChange={(kind) => stairsSettings.patch({ kind })}
        />
      </Row>
      <Row label="Turn">
        <Stepper
          value={s.turn}
          min={0}
          max={270}
          step={90}
          unit="°"
          wrap
          onChange={(turn) => stairsSettings.patch({ turn })}
        />
      </Row>
      <Row label="Colour">
        <Swatches
          value={s.color}
          colors={STAIR_COLORS}
          label="Stairs colour"
          onChange={(color) => stairsSettings.patch({ color })}
        />
      </Row>
      <Hint>
        {s.kind === "well"
          ? "Tap to place. A shared stairwell has stairs, an elevator and a door on every floor, from the basement to the top."
          : s.kind === "lift"
            ? "Tap to place. It stops at every floor, and its doors turn away from walls. Try it in Walk or FPS."
            : "Tap to place. Stairs climb one floor, and the floor above opens for them."}
      </Hint>
    </>
  );
};
