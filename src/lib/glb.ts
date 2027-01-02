import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { TownFile } from "@/core/doc/townFile";
import { nodeName, placeObject, type TownView } from "@/core/engine/TownView";
import { toGeometry } from "@/core/engine/materials";
import { MeshBuilder, type MeshPart, type P3 } from "@/core/geometry/MeshBuilder";
import { triangulate } from "@/core/geometry/ground";

/** Neon triangles by their colour, each to become a material of its own. */
const byColor = (part: MeshPart) => {
  const out = new Map<string, { rgb: P3; part: MeshPart }>();
  for (let i = 0; i < part.positions.length / 9; i++) {
    const rgb = part.colors.slice(i * 9, i * 9 + 3) as P3;
    const key = rgb
      .map((v) =>
        Math.round(Math.min(1, v) ** (1 / 2.2) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
    let to = out.get(key);
    if (!to) out.set(key, (to = { rgb, part: { positions: [], uvs: [], colors: [] } }));
    to.part.positions.push(...part.positions.slice(i * 9, i * 9 + 9));
    to.part.uvs.push(...part.uvs.slice(i * 6, i * 6 + 6));
  }
  return out;
};

/**
 * The town as a .glb. Node names are the objects' custom ids, their properties
 * are glTF extras, spawn points end in "-spawn" and water nodes and materials
 * in "-water". Neon materials end in "-neon", one for each colour, so that
 * drsounds/soarfulness knows them. The town itself rides along in the scene's extras, so the same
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
      // Lamp shades: exported as an unlit material.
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
  /** Shines by its emission, which soarfulness can recolour. */
  const neon = (key: string, hex: string, rgb: P3) => {
    const id = `${key} ${hex}`;
    const old = materials.get(id);
    if (old) return old;
    const { map } = view.materials.get(key);
    const m = new THREE.MeshStandardMaterial({
      name: key.startsWith("neon:")
        ? "poster-neon"
        : `${key === "neon-sign" ? "sign-" : ""}${hex}-neon`,
      map,
      emissiveMap: map,
      metalness: 0,
      roughness: 1,
    });
    m.color.setRGB(...rgb);
    m.emissive.setRGB(...rgb);
    materials.set(id, m);
    return m;
  };
  const meshes = (b: MeshBuilder, prefix: string, parent: THREE.Object3D) => {
    for (const [key, part] of b.parts) {
      if (key === "glow" || (key === "pool-water" && !withWater)) continue;
      if (key.startsWith("neon")) {
        for (const [hex, { rgb, part: some }] of byColor(part)) {
          const mesh = new THREE.Mesh(toGeometry(some), neon(key, hex, rgb));
          mesh.name = mesh.material.name;
          parent.add(mesh);
        }
        continue;
      }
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
