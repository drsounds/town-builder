import { Choice, Hint, Row, Stepper, Swatches } from "@/components/controls";
import { OPENING_KINDS, type OpeningKind } from "@/core/doc/types";
import { OPENINGS } from "@/core/geometry/interior";
import { useStore } from "@/core/store";
import { OPENING_COLORS, openingSettings } from "./settings";

type Look = { kind: OpeningKind; width: number; color: string };

export const OpeningFields = ({
  value,
  onChange,
}: {
  value: Look;
  onChange: (v: Partial<Look>) => void;
}) => (
  <>
    <Row label="Kind" stack>
      <Choice
        value={value.kind}
        options={OPENING_KINDS.map((k) => [k, OPENINGS[k].label])}
        onChange={(kind) => onChange({ kind, width: OPENINGS[kind].width })}
      />
    </Row>
    <Row label="Width">
      <Stepper
        value={value.width}
        min={0.7}
        max={8}
        step={0.1}
        unit=" m"
        onChange={(width) => onChange({ width })}
      />
    </Row>
    <Row label="Colour">
      <Swatches
        value={value.color}
        colors={OPENING_COLORS}
        label="Frame colour"
        onChange={(color) => onChange({ color })}
      />
    </Row>
  </>
);

export const OpeningPanel = () => {
  const s = useStore(openingSettings);
  return (
    <>
      <OpeningFields value={s} onChange={openingSettings.patch} />
      <Hint>Tap a wall. In an outer wall it also opens the facade.</Hint>
    </>
  );
};
