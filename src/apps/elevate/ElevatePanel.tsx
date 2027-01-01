import { Choice, Hint, Row, Slider } from "@/components/controls";
import { useStore } from "@/core/store";
import { elevateSettings } from "./settings";

export const ElevatePanel = () => {
  const s = useStore(elevateSettings);
  return (
    <>
      <Row label="Brush" stack>
        <Choice
          value={s.shape}
          options={[
            ["raise", "Raise"],
            ["lower", "Lower"],
            ["flatten", "Level"],
            ["smooth", "Smooth"],
          ]}
          onChange={(shape) => elevateSettings.patch({ shape })}
        />
      </Row>
      <Row label="Size">
        <Slider
          value={s.radius}
          min={10}
          max={160}
          step={5}
          unit=" m"
          onChange={(radius) => elevateSettings.patch({ radius })}
        />
      </Row>
      <Row label="Speed">
        <Slider
          value={s.speed}
          min={1}
          max={25}
          step={1}
          unit=" m/s"
          onChange={(speed) => elevateSettings.patch({ speed })}
        />
      </Row>
      <Row label="Flat top">
        <Slider
          value={Math.round(s.hardness * 100)}
          min={0}
          max={95}
          step={5}
          unit="%"
          onChange={(v) => elevateSettings.patch({ hardness: v / 100 })}
        />
      </Row>
      <Hint>
        Press and hold. Streets, blocks and buildings move with the ground. “Level” evens out to the
        height where you press.
      </Hint>
    </>
  );
};
