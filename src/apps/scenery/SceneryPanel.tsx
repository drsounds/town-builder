import { Choice, Hint, Row, Stepper, Toggle } from "@/components/controls";
import { SCENERY } from "@/core/geometry/objects";
import { useStore } from "@/core/store";
import { scenerySettings } from "./settings";

const GROUPS = ["Nature", "Street", "Park", "Vehicles"] as const;

export const SceneryPanel = () => {
  const s = useStore(scenerySettings);
  return (
    <>
      {GROUPS.map((g) => (
        <Row key={g} label={g} stack>
          <Choice
            value={s.kind}
            options={Object.entries(SCENERY)
              .filter(([, d]) => d.group === g)
              .map(([k, d]) => [k, d.label])}
            onChange={(kind) => scenerySettings.patch({ kind })}
          />
        </Row>
      ))}
      <Toggle label="Draw a row" value={s.row} onChange={(row) => scenerySettings.patch({ row })} />
      <Row label="Turn">
        <Stepper
          value={s.turn}
          min={0}
          max={345}
          step={15}
          unit="°"
          wrap
          onChange={(turn) => scenerySettings.patch({ turn })}
        />
      </Row>
      <Hint>
        {s.row
          ? "Drag a line. Fences and hedges join up."
          : "Tap to place. Lamps, signs and parked cars line up with the curb."}
      </Hint>
    </>
  );
};
