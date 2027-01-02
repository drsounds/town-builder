import { Choice, Row, Stepper, Swatches, Toggle } from "@/components/controls";
import { PALETTES, type BuildingLook } from "@/core/doc/objectOps";
import { MOST_BASEMENTS } from "@/core/geometry/buildings";
import type { BuildingForm, BuildingStyle, RoofType } from "@/core/doc/types";

const STYLES: [BuildingStyle, string][] = [
  ["brick", "Brick"],
  ["plaster", "Plaster"],
  ["office", "Office"],
  ["glass", "Glass"],
  ["warehouse", "Warehouse"],
  ["house", "House"],
  ["futuristic", "Futuristic"],
  ["retrofuture", "Retro sci-fi"],
  ["cyberpunk", "Cyberpunk"],
  ["spaceage", "Space age"],
];
const FORMS: [BuildingForm, string][] = [
  ["block", "Straight"],
  ["steps", "Steps"],
  ["taper", "Tapered"],
  ["twist", "Twisted"],
  ["pods", "Pods"],
  ["dome", "Dome"],
  ["saucer", "Saucer"],
  ["rocket", "Rocket"],
];
const ROOFS: [RoofType, string][] = [
  ["flat", "Flat"],
  ["gable", "Gable"],
  ["hip", "Hip"],
  ["dome", "Dome"],
  ["spire", "Spire"],
];
/** Shapes that end in a roof of their own. */
const ROOFED: BuildingForm[] = ["dome", "saucer", "rocket"];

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
    <Row label="Shape" stack>
      <Choice value={value.form} options={FORMS} onChange={(form) => onChange({ form })} />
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
    {value.form !== "saucer" && (
      <Row label="Basements">
        <Stepper
          value={value.basements ?? 1}
          min={0}
          max={MOST_BASEMENTS}
          step={1}
          onChange={(basements) => onChange({ basements })}
        />
      </Row>
    )}
    {!ROOFED.includes(value.form) && (
      <Row label="Roof" stack>
        <Choice value={value.roof} options={ROOFS} onChange={(roof) => onChange({ roof })} />
      </Row>
    )}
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
    {PALETTES[value.style].accents && (
      <Row label="Lights">
        <Swatches
          value={value.accent}
          colors={PALETTES[value.style].accents!}
          onChange={(accent) => onChange({ accent })}
          label="Light colour"
        />
      </Row>
    )}
  </>
);
