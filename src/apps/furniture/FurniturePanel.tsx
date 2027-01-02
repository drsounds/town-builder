import { Choice, Hint, Row, Stepper, Swatches } from "@/components/controls";
import { FURNITURE, FURNITURE_GROUPS } from "@/core/geometry/furniture";
import { useStore } from "@/core/store";
import { FURNITURE_COLORS, furnitureSettings } from "./settings";

export const FurniturePanel = () => {
  const s = useStore(furnitureSettings);
  return (
    <>
      <Row label="Turn">
        <Stepper
          value={s.turn}
          min={0}
          max={315}
          step={45}
          unit="°"
          wrap
          onChange={(turn) => furnitureSettings.patch({ turn })}
        />
      </Row>
      <Row label="Colour">
        <Swatches
          value={s.color || FURNITURE[s.kind].color}
          colors={FURNITURE_COLORS}
          label="Furniture colour"
          onChange={(color) => furnitureSettings.patch({ color })}
        />
      </Row>
      {FURNITURE_GROUPS.map((g) => (
        <Row key={g} label={g} stack>
          <Choice
            value={s.kind}
            options={Object.entries(FURNITURE)
              .filter(([, d]) => d.group === g)
              .map(([k, d]) => [k, d.label])}
            onChange={(kind) => furnitureSettings.patch({ kind, color: "" })}
          />
        </Row>
      ))}
      <Hint>Tap to place. Near a wall, sofas, beds and shelves turn their back to it.</Hint>
    </>
  );
};
