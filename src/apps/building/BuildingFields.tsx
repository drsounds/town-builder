import { Choice, Row, Stepper, Swatches, Toggle } from "@/components/controls";
import { PALETTES, type BuildingLook } from "@/core/doc/objectOps";
import type { BuildingStyle } from "@/core/doc/types";

const STYLES: [BuildingStyle, string][] = [
  ["brick", "Brick"],
  ["plaster", "Plaster"],
  ["office", "Office"],
  ["glass", "Glass"],
  ["warehouse", "Warehouse"],
  ["house", "House"],
];

/** The look of a building, for the tool and for the selected building. */
export const BuildingFields = ({
  value,
  onChange,
  onStyle,
}: {
  value: BuildingLook;
  onChange: (v: Partial<BuildingLook>) => void;
  onStyle?: (s: BuildingStyle) => void;
}) => (
  <>
    <Row label="Style" stack>
      <Choice
        value={value.style}
        options={STYLES}
        onChange={(style) => (onStyle ? onStyle(style) : onChange({ style }))}
      />
    </Row>
    <Row label="Floors">
      <Stepper
        value={value.floors}
        min={1}
        max={60}
        step={1}
        onChange={(floors) => onChange({ floors })}
      />
    </Row>
    <Row label="Roof" stack>
      <Choice
        value={value.roof}
        options={[
          ["flat", "Flat"],
          ["gable", "Gable"],
          ["hip", "Hip"],
        ]}
        onChange={(roof) => onChange({ roof })}
      />
    </Row>
    <Toggle
      label="Shop at street level"
      value={value.shop}
      onChange={(shop) => onChange({ shop })}
    />
    <Row label="Walls">
      <Swatches
        value={value.color}
        colors={PALETTES[value.style].walls}
        onChange={(color) => onChange({ color })}
        label="Wall colour"
      />
    </Row>
    <Row label="Roof">
      <Swatches
        value={value.roofColor}
        colors={PALETTES[value.style].roofs}
        onChange={(roofColor) => onChange({ roofColor })}
        label="Roof colour"
      />
    </Row>
  </>
);
