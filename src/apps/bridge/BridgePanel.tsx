import { Choice, Hint, Row, Stepper } from "@/components/controls";
import { ROAD_TYPES, type RoadType } from "@/core/doc/types";
import { useStore } from "@/core/store";
import { bridgeSettings } from "./settings";

export const BridgePanel = () => {
  const s = useStore(bridgeSettings);
  return (
    <>
      <Row label="Style" stack>
        <Choice
          value={s.style}
          options={[
            ["beam", "Beam"],
            ["arch", "Arch"],
            ["suspension", "Suspension"],
          ]}
          onChange={(style) => bridgeSettings.patch({ style })}
        />
      </Row>
      <Row label="Street" stack>
        <Choice
          value={s.type}
          options={(Object.keys(ROAD_TYPES) as RoadType[]).map((t) => [
            t,
            ROAD_TYPES[t].label.split(",")[0],
          ])}
          onChange={(type) => bridgeSettings.patch({ type })}
        />
      </Row>
      <Row label="Clearance">
        <Stepper
          value={s.clearance}
          min={0}
          max={40}
          step={1}
          unit=" m"
          onChange={(clearance) => bridgeSettings.patch({ clearance })}
        />
      </Row>
      <Hint>
        Drag from one bank to the other. Any street drawn across water becomes a flat bridge by
        itself.
      </Hint>
    </>
  );
};
