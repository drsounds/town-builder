import { addObject, freeName } from "@/core/doc/objectOps";
import { sampleTown } from "@/core/doc/sample";
import { fromBase64, readTown, toBase64, townInGlb, type TownFile } from "@/core/doc/townFile";
import { emptyTown, IDENTITY, waterTown } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { toast, town, ui } from "@/core/store";
import { addAsset, assetBytes, loadAssets } from "./assets";
import { fileName, readFile, saveFile } from "./files";

// What the town menu does: new, open, save, import, export.

const wholeFile = (): TownFile => {
  const doc = town.get();
  const used = new Set(doc.objects.flatMap((o) => (o.type === "model" ? [o.asset] : [])));
  const assets = doc.assets.filter((a) => used.has(a.id));
  const data = assets.flatMap((a) => {
    const b = assetBytes(a.id);
    return b ? [[a.id, toBase64(b)]] : [];
  });
  return { ...doc, assets, ...(data.length ? { assetData: Object.fromEntries(data) } : {}) };
};

const say = (e: unknown) => toast(e instanceof Error ? e.message : "That didn't work.");

export const newTown = (engine: Engine) => {
  town.open(emptyTown());
  ui.patch({ selection: null, panel: null, level: 0 });
  engine.frameTown();
  toast("New town. Undo brings the old one back.");
};

export const newWaterTown = (engine: Engine) => {
  town.open(waterTown());
  ui.patch({ selection: null, panel: null, level: 0, tool: "land" });
  engine.frameTown();
  toast("All water. Draw some land to build on. Undo brings the old town back.");
};

export const openSample = (engine: Engine) => {
  town.open(sampleTown());
  ui.patch({ selection: null, panel: null });
  engine.frameTown();
  toast("Sample town opened. Undo brings yours back.");
};

export const saveJson = async () => {
  try {
    const done = await saveFile(
      `${fileName(town.get().name)}.json`,
      JSON.stringify(wholeFile()),
      "application/json",
    );
    if (done) toast("Town saved as .json");
  } catch (e) {
    say(e);
  }
};

export const saveGlb = async (engine: Engine) => {
  try {
    const { exportWater } = ui.get();
    toast("Exporting…");
    const { exportGlb } = await import("./glb");
    const done = await saveFile(
      `${fileName(town.get().name)}.glb`,
      await exportGlb(engine.view, wholeFile(), exportWater),
      "model/gltf-binary",
    );
    if (done) toast(exportWater ? "Town exported as .glb" : "Town exported as .glb, without water");
  } catch (e) {
    say(e);
  }
};

const openRaw = async (engine: Engine, raw: unknown) => {
  const { doc, assets } = readTown(raw);
  const data = Object.fromEntries(Object.entries(assets).map(([id, s]) => [id, fromBase64(s)]));
  town.open(doc);
  ui.patch({ selection: null, panel: null });
  engine.frameTown();
  const missing = await loadAssets(engine.view, doc, data);
  toast(
    missing.length ? `${doc.name} opened, without ${missing.join(", ")}` : `${doc.name} opened`,
  );
};

/** Puts an imported model in the middle of the view and selects it. */
export const importModel = async (engine: Engine, name: string, data: Uint8Array) => {
  const asset = await addAsset(engine.view, name, data);
  const at = engine.rig.target;
  let id = "";
  town.edit((d) => {
    d.assets.push(asset);
    id = addObject(d, {
      ...IDENTITY,
      type: "model",
      asset: asset.id,
      name: freeName(d, name.replace(/\.\w+$/, "")),
      props: {},
      x: Math.round(at.x),
      z: Math.round(at.z),
    });
  });
  ui.patch({ tool: "select", selection: { kind: "object", id }, panel: null });
  toast(`${name} imported. Drag it into place.`);
};

/** Opens a town (.json, or a .glb exported from here) or imports any other .glb as a model. */
export const openFile = async (engine: Engine, file: File, as: "town" | "model" = "town") => {
  try {
    const { name, data } = await readFile(file);
    if (/\.json$/i.test(name))
      return await openRaw(engine, JSON.parse(new TextDecoder().decode(data)));
    if (!/\.glb$/i.test(name)) throw new Error("Open a .json or .glb file.");
    const inside = as === "town" ? townInGlb(data) : null;
    if (inside) await openRaw(engine, inside);
    else await importModel(engine, name, data);
  } catch (e) {
    say(e instanceof SyntaxError ? new Error("That file is damaged or not a town.") : e);
  }
};
