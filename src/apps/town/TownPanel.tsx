import { Box, Download, FilePlus2, FolderOpen, Import, Map as MapIcon, Waves } from "lucide-react";
import { Button, Hint, Row, TextField, Toggle } from "@/components/controls";
import type { Engine } from "@/core/engine/Engine";
import { town, ui, useStore } from "@/core/store";
import { pickFile } from "@/lib/files";
import { saveState } from "@/lib/storage";
import { newTown, newWaterTown, openFile, openSample, saveGlb, saveJson } from "@/lib/townActions";

export const TownPanel = ({ engine }: { engine: Engine }) => {
  const doc = useStore(town);
  const saved = useStore(saveState);
  const exportWater = useStore(ui, (u) => u.exportWater);
  const open = async (as: "town" | "model") => {
    const f = await pickFile(as === "town" ? ".json,.glb,.zip" : ".glb,.zip");
    if (f) await openFile(engine, f, as);
  };
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return (
    <>
      <Row label="Name" stack>
        <TextField
          id="town-name"
          label="Town name"
          value={doc.name}
          onChange={(name) => town.edit((d) => void (d.name = name))}
        />
      </Row>
      <div className="grid grid-cols-2 gap-2 py-2">
        <Button icon={FilePlus2} onClick={() => newTown(engine)}>
          New town
        </Button>
        <Button icon={Waves} onClick={() => newWaterTown(engine)}>
          New water town
        </Button>
        <Button icon={MapIcon} onClick={() => openSample(engine)}>
          Sample town
        </Button>
        <Button icon={FolderOpen} onClick={() => open("town")}>
          Open file
        </Button>
        <Button icon={Import} onClick={() => open("model")}>
          Import .glb
        </Button>
        <Button icon={Download} onClick={saveJson}>
          Save .json
        </Button>
        <Button icon={Box} onClick={() => saveGlb(engine)}>
          Export .glb
        </Button>
      </div>
      <Toggle
        label="Water surface in .glb"
        value={exportWater}
        onChange={(v) => ui.patch({ exportWater: v })}
      />
      <Hint>
        {saved === "off"
          ? "This browser doesn't let the town be saved automatically. Save it as a file before you leave."
          : "Saved automatically in this browser. Files you save open again here, .glb exports too."}
      </Hint>
      <p className="ui-ink-faint pt-2 text-xs">
        {count(Object.keys(doc.edges).length, "street piece")},{" "}
        {count(doc.objects.length, "object")} · build {__BUILD_INFO__.buildNumber}
      </p>
    </>
  );
};
