import { Mesh, type Object3D } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { TownView } from "@/core/engine/TownView";
import { newId, type Asset, type TownDoc } from "@/core/doc/types";
import { getAsset, putAsset } from "./storage";

/** The bytes of every .glb used this session, by asset id. */
const bytes = new Map<string, Uint8Array>();
export const assetBytes = (id: string) => bytes.get(id);

const parse = (data: Uint8Array): Promise<Object3D> => {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = data.slice().buffer;
  return new Promise((resolve, reject) =>
    loader.parse(
      buffer,
      "",
      (g) => {
        g.scene.traverse((o) => {
          if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
        });
        resolve(g.scene);
      },
      reject,
    ),
  );
};

export const addAsset = async (view: TownView, name: string, data: Uint8Array): Promise<Asset> => {
  const scene = await parse(data);
  const asset = { id: newId("a"), name };
  bytes.set(asset.id, data);
  // Without storage the model still works until the page closes.
  await putAsset(asset.id, data).catch(() => {});
  view.setModel(asset.id, scene);
  return asset;
};

/** Loads the models a town uses: from the given data, or from the autosave. */
export const loadAssets = async (
  view: TownView,
  doc: TownDoc,
  given: Record<string, Uint8Array> = {},
): Promise<string[]> => {
  const missing: string[] = [];
  for (const a of doc.assets) {
    if (view.hasModel(a.id) && !given[a.id]) continue;
    try {
      const data = given[a.id] ?? bytes.get(a.id) ?? (await getAsset(a.id));
      if (!data) throw new Error("missing");
      bytes.set(a.id, data);
      if (given[a.id]) await putAsset(a.id, data).catch(() => {});
      view.setModel(a.id, await parse(data));
    } catch {
      missing.push(a.name);
    }
  }
  return missing;
};
