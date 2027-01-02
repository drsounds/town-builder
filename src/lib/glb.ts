import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { TownFile } from "@/core/doc/townFile";
import { nodeName, placeObject, type TownView } from "@/core/engine/TownView";
import { toGeometry } from "@/core/engine/materials";
import { MeshBuilder } from "@/core/geometry/MeshBuilder";
import { triangulate } from "@/core/geometry/ground";

/**
 * The town as a .glb. Node names are the objects' custom ids, their properties
 * are glTF extras, spawn points end in "-spawn" and water nodes and materials
 * in "-water". The town itself rides along in the scene's extras, so the same
 * file opens again for editing, also when its water surface was left out.
 */
export const exportGlb = async (
  view: TownView,
  file: TownFile,
  withWater = true,
): Promise<Uint8Array> => {
  const scene = new THREE.Scene();
  scene.name = file.name;
  scene.userData.townBuilder = JSON.stringify(file);
  const materials = new Map<string, THREE.Material>();
  const material = (key: string) => {
    const m = materials.get(key);
    if (m) return m;
    const src = view.materials.get(key);
    if (src instanceof THREE.MeshBasicMaterial) {
      // Neon: exported as an unlit material.
      materials.set(key, src);
      return src;
    }
    const lit = new THREE.MeshStandardMaterial({
      name: src.name,
      map: src.map,
      vertexColors: src.vertexColors,
      metalness: 0,
      roughness: key === "water" ? 0.2 : 1,
    });
    if (key === "water") Object.assign(lit, { transparent: true, opacity: 0.82 });
    if (key === "pool-water")
      Object.assign(lit, {
        transparent: true,
        opacity: 0.6,
        roughness: 0.2,
        side: THREE.DoubleSide,
      });
    if (key === "glass") Object.assign(lit, { transparent: true, opacity: 0.32, roughness: 0.1 });
    if (key === "lamp") lit.emissive.set("#fff0c0");
    materials.set(key, lit);
    return lit;
  };
  const group = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    scene.add(g);
    return g;
  };
  const meshes = (b: MeshBuilder, prefix: string, parent: THREE.Object3D) => {
    for (const [key, part] of b.parts) {
      if (key === "pool-water" && !withWater) continue;
      const mesh = new THREE.Mesh(toGeometry(part), material(key));
      mesh.name = prefix ? `${prefix}-${key}` : mesh.material.name;
      parent.add(mesh);
    }
  };

  const land = group("land");
  for (const [key, part] of view.landMesh.parts) {
    if (key === "water") continue;
    const mesh = new THREE.Mesh(toGeometry(part), material(key));
    mesh.name = `town-${key}`;
    land.add(mesh);
  }
  const water = withWater ? group("waters") : null;
  view.town.waters.forEach((w, i) => {
    if (!water) return;
    const b = new MeshBuilder();
    for (const poly of w.poly)
      for (const t of triangulate(poly, () => w.y))
        b.flat("water", [t.a[0], w.y, t.a[1]], [t.b[0], w.y, t.b[1]], [t.c[0], w.y, t.c[1]], 1, 8);
    const part = b.parts.get("water");
    if (!part) return;
    const mesh = new THREE.Mesh(toGeometry(part), material("water"));
    mesh.name = `town-${i + 1}-water`;
    water.add(mesh);
  });

  const buildings = group("buildings");
  const scenery = group("scenery");
  const nodes = group("nodes");
  for (const o of file.objects) {
    let node: THREE.Object3D;
    if (o.type === "building") {
      node = new THREE.Group();
      meshes(view.buildingGeometry(o), "", node);
      buildings.add(node);
    } else if (o.type === "scenery") {
      node = new THREE.Mesh(view.kit(o.kind), material("kit"));
      scenery.add(node);
    } else {
      node = view.single(o, false);
      nodes.add(node);
    }
    placeObject(node, o, view.groundAt(o.x, o.z));
    node.name = o.type === "scenery" && !o.name ? o.kind : nodeName(o);
    node.userData = { type: o.type, ...(o.type === "spawn" ? { spawn: o.spawn } : {}), ...o.props };
  }
  const out = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: false });
  return new Uint8Array(out as ArrayBuffer);
};
