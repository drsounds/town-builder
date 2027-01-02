import { Choice, Hint, Row, Stepper, Swatches } from "@/components/controls";
import { SHALLOWEST } from "@/core/geometry/interior";
import { useStore } from "@/core/store";
import { BOARDS, POOL_COLORS, poolSettings } from "./settings";

const HINTS = {
  pool: "Drag from corner to corner. The pool hangs into the floor below, or goes into the ground.",
  board:
    "Tap next to a pool. It turns to the water, and the floors above open up where it needs the height.",
  hall: "Drag from corner to corner. The floors above leave this part open, with a railing around it.",
};

export const PoolPanel = () => {
  const s = useStore(poolSettings);
  return (
    <>
      <Row label="Draw" stack>
        <Choice
          value={s.draw}
          options={[
            ["pool", "Pool"],
            ["board", "Diving"],
            ["hall", "High hall"],
          ]}
          onChange={(draw) => poolSettings.patch({ draw })}
        />
      </Row>
      {s.draw === "pool" && (
        <>
          <Row label="Shape" stack>
            <Choice
              value={s.shape}
              options={[
                ["rect", "Straight"],
                ["oval", "Oval"],
                ["kidney", "Kidney"],
              ]}
              onChange={(shape) => poolSettings.patch({ shape })}
            />
          </Row>
          <Row label="Depth">
            <Stepper
              value={s.depth}
              min={SHALLOWEST}
              max={6}
              step={0.2}
              unit=" m"
              onChange={(depth) => poolSettings.patch({ depth })}
            />
          </Row>
          <Row label="Tiles">
            <Swatches
              value={s.color}
              colors={POOL_COLORS}
              label="Tile colour"
              onChange={(color) => poolSettings.patch({ color })}
            />
          </Row>
        </>
      )}
      {s.draw === "board" && (
        <Row label="Kind" stack>
          <Choice
            value={s.board}
            options={BOARDS}
            onChange={(board) => poolSettings.patch({ board })}
          />
        </Row>
      )}
      {s.draw === "hall" && (
        <Row label="Floors up">
          <Stepper
            value={s.floors}
            min={1}
            max={10}
            step={1}
            onChange={(floors) => poolSettings.patch({ floors })}
          />
        </Row>
      )}
      <Hint>{HINTS[s.draw]}</Hint>
    </>
  );
};
