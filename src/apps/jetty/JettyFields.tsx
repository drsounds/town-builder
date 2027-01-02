import { Choice, Row, Slider, Stepper } from "@/components/controls";
import type { JettyLook } from "./settings";

/** What a jetty looks like, for the tool and for a selected jetty. */
export const JettyFields = ({
  value,
  onChange,
  onStart,
  onEnd,
}: {
  value: JettyLook;
  onChange: (part: Partial<JettyLook>) => void;
  onStart?: () => void;
  onEnd?: () => void;
}) => (
  <>
    <Row label="Stairs" stack>
      <Choice
        value={value.stairs}
        options={[
          ["none", "None"],
          ["end", "End"],
          ["left", "Left"],
          ["right", "Right"],
        ]}
        onChange={(stairs) => onChange({ stairs })}
      />
    </Row>
    <Row label="Ladders">
      <Stepper
        value={value.ladders}
        min={0}
        max={12}
        step={1}
        onChange={(ladders) => onChange({ ladders })}
      />
    </Row>
    <Row label="Width">
      <Slider
        value={value.width}
        min={1.2}
        max={10}
        step={0.2}
        unit=" m"
        onStart={onStart}
        onEnd={onEnd}
        onChange={(width) => onChange({ width })}
      />
    </Row>
    <Row label="Above water">
      <Slider
        value={value.height}
        min={0.2}
        max={2}
        step={0.1}
        unit=" m"
        onStart={onStart}
        onEnd={onEnd}
        onChange={(height) => onChange({ height })}
      />
    </Row>
  </>
);
