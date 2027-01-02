import { Choice, Hint, Row, Stepper } from "@/components/controls";
import { MIXES, type Mix } from "@/core/doc/objectOps";
import { useStore } from "@/core/store";
import { fillSettings } from "./settings";

export const FillPanel = () => {
  const s = useStore(fillSettings);
  return (
    <>
      <Row label="Fill with" stack>
        <Choice
          value={s.what}
          options={[
            ["surface", "Ground"],
            ["buildings", "Buildings"],
          ]}
          onChange={(what) => fillSettings.patch({ what })}
        />
      </Row>
      {s.what === "surface" ? (
        <>
          <Row label="Ground" stack>
            <Choice
              value={s.surface}
              options={[
                ["grass", "Grass"],
                ["paving", "Plaza"],
                ["parking", "Parking"],
                ["sand", "Sand"],
                ["dirt", "Dirt"],
                ["water", "Water"],
              ]}
              onChange={(surface) => fillSettings.patch({ surface })}
            />
          </Row>
          <Row label="Raise block">
            <Stepper
              value={s.lift}
              min={-20}
              max={30}
              step={0.5}
              unit=" m"
              onChange={(lift) => fillSettings.patch({ lift })}
            />
          </Row>
          <Hint>Tap a block. A raised block gets a retaining wall around it.</Hint>
        </>
      ) : (
        <>
          <Row label="Kind" stack>
            <Choice
              value={s.mix}
              options={(Object.keys(MIXES) as Mix[]).map((m) => [m, MIXES[m].label])}
              onChange={(mix) => fillSettings.patch({ mix })}
            />
          </Row>
          <Row label="Front yard">
            <Stepper
              value={s.yard}
              min={0}
              max={12}
              step={1}
              unit=" m"
              onChange={(yard) => fillSettings.patch({ yard })}
            />
          </Row>
          <Hint>Tap a block to line its streets with buildings.</Hint>
        </>
      )}
    </>
  );
};
