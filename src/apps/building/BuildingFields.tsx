import { Choice, Row, Stepper, Swatches, Toggle } from "@/components/controls";
import { NEON_COLORS, PALETTES, type BuildingLook } from "@/core/doc/objectOps";
import { MOST_BASEMENTS } from "@/core/geometry/buildings";
import type { BuildingForm, BuildingStyle, NeonLights, RoofType } from "@/core/doc/types";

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
  ["neonoir", "Neon noir"],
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
  ["capsule", "Capsule"],
  ["discs", "Stacked rings"],
  ["lookout", "Lookout"],
  ["skybridge", "Skybridge"],
];
const ROOFS: [RoofType, string][] = [
  ["flat", "Flat"],
  ["gable", "Gable"],
  ["hip", "Hip"],
  ["dome", "Dome"],
  ["spire", "Spire"],
];
/** Shapes that end in a roof of their own. */
const ROOFED: BuildingForm[] = ["dome", "saucer", "rocket", "capsule", "lookout", "skybridge"];
const NEON: [NeonLights, string][] = [
  ["usual", "Usual"],
  ["rings", "Rings"],
  ["arches", "Arches"],
  ["full", "Both"],
  ["none", "None"],
];

/** Whether a light colour shows anywhere on it. */
const shines = ({ style, form, neon = "usual" }: BuildingLook) =>
  neon !== "none" &&
  (neon !== "usual" || !!PALETTES[style].accents || ROOFED.includes(form) || form === "discs");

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
    {value.form !== "saucer" && value.form !== "skybridge" && (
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
    {value.form !== "skybridge" && (
      <Toggle
        label="Shop at street level"
        value={value.shop}
        onChange={(shop) => onChange({ shop })}
      />
    )}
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
    <Row label="Neon" stack>
      <Choice
        value={value.neon ?? "usual"}
        options={NEON}
        onChange={(neon) => onChange({ neon })}
      />
    </Row>
    {shines(value) && (
      <>
        <Row label="Lights">
          <Swatches
            value={value.accent}
            colors={PALETTES[value.style].accents ?? NEON_COLORS}
            onChange={(accent) => onChange({ accent })}
            label="Light colour"
          />
        </Row>
        <Row label="Second light">
          <Swatches
            value={value.accent2 || value.accent}
            colors={PALETTES[value.style].accents ?? NEON_COLORS}
            onChange={(accent2) => onChange({ accent2 })}
            label="Second light colour"
          />
        </Row>
      </>
    )}
  </>
);
