import { Maximize } from "lucide-react";
import { Button, Choice, Row, Slider, Toggle } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import { town, ui, useStore } from "@/core/store";

const clock = (h: number) =>
  `${String(Math.floor(h) % 24).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

export const ViewPanel = ({ engine }: { engine: Engine }) => {
  const s = useStore(town, (d) => d.settings);
  const u = useStore(ui);
  return (
    <>
      <Row label="Time of day">
        <Slider
          value={s.timeOfDay}
          min={0}
          max={24}
          step={0.25}
          format={clock}
          onChange={(v) => town.tweak((d) => void (d.settings.timeOfDay = v))}
        />
      </Row>
      <Row label="AI cars">
        <Slider
          value={s.traffic}
          min={0}
          max={60}
          step={1}
          onChange={(v) => town.tweak((d) => void (d.settings.traffic = v))}
        />
      </Row>
      <Row label="Drive on the">
        <Choice
          value={s.driveSide}
          options={[
            ["left", "Left"],
            ["right", "Right"],
          ]}
          onChange={(v) => town.tweak((d) => void (d.settings.driveSide = v))}
        />
      </Row>
      <Row label="Grid">
        <Choice
          value={String(u.grid)}
          options={["1", "2", "4", "8", "16"].map((g) => [g, `${g} m`])}
          onChange={(g) => ui.patch({ grid: Number(g) })}
        />
      </Row>
      <Toggle
        label="Snap to grid and edges"
        value={u.snap}
        onChange={(snap) => ui.patch({ snap })}
      />
      <Toggle
        label="See underground"
        value={u.underground}
        onChange={(underground) => ui.patch({ underground })}
      />
      <Toggle label="Shadows" value={u.shadows} onChange={(shadows) => ui.patch({ shadows })} />
      <Toggle label="Year 2000 pixels" value={u.retro} onChange={(retro) => ui.patch({ retro })} />
      <div className="pt-2">
        <Button icon={Maximize} onClick={() => engine.frameTown()}>
          Show whole town
        </Button>
      </div>
    </>
  );
};
