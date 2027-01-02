import { Choice, Row, Swatches } from "@/components/controls";
import type { Finish, Flooring, Wallpaper } from "@/core/doc/types";

const FLOORS: [Flooring, string][] = [
  ["parquet", "Parquet"],
  ["boards", "Boards"],
  ["tiles", "Tiles"],
  ["checker", "Checker"],
  ["carpet", "Carpet"],
  ["marble", "Marble"],
  ["concrete", "Concrete"],
];
const PAPERS: [Wallpaper, string][] = [
  ["plain", "Paint"],
  ["stripes", "Stripes"],
  ["panel", "Panels"],
  ["tiles", "Tiles"],
  ["bricks", "Bricks"],
  ["wood", "Wood"],
];
const FLOOR_COLORS = ["#b98a5a", "#7d5638", "#e4ddcd", "#8f9aa3", "#a8433a", "#4d7d6a"];
const PAPER_COLORS = ["#f4f1ea", "#e9dfc8", "#c9d8dc", "#d9a77b", "#9fb89a", "#3c4a5e"];

/** Flooring and wallpaper, for the tool, a room and the rest of a floor. */
export const FinishFields = ({
  value,
  onChange,
}: {
  value: Finish;
  onChange: (v: Partial<Finish>) => void;
}) => (
  <>
    <Row label="Floor" stack>
      <Choice value={value.floor} options={FLOORS} onChange={(floor) => onChange({ floor })} />
    </Row>
    <Row label="Floor colour">
      <Swatches
        value={value.floorColor}
        colors={FLOOR_COLORS}
        label="Floor colour"
        onChange={(floorColor) => onChange({ floorColor })}
      />
    </Row>
    <Row label="Walls" stack>
      <Choice value={value.paper} options={PAPERS} onChange={(paper) => onChange({ paper })} />
    </Row>
    <Row label="Wall colour">
      <Swatches
        value={value.paperColor}
        colors={PAPER_COLORS}
        label="Wall colour"
        onChange={(paperColor) => onChange({ paperColor })}
      />
    </Row>
  </>
);
