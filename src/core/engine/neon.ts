import * as THREE from "three";

// Neon is marked by name, as in drsounds/soarfulness: a material whose name
// ends in "-neon" shines in its own colour, or in one that is chosen for it.
// Blender's ".001" may follow.

const NEON = /-neon(\.\d+)?$/i;
export const isNeon = (name: string) => NEON.test(name.trim());

/** Imported models with neon in them, by asset id. */
const lit = new Set<string>();
export const hasNeon = (asset: string) => lit.has(asset);

type Tintable = THREE.Material & {
  color?: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  emissiveMap?: THREE.Texture | null;
  map?: THREE.Texture | null;
};

/** Changes each neon material under `root` once, also where several meshes share it. */
const eachNeon = (root: THREE.Object3D, change: (m: Tintable) => Tintable) => {
  const done = new Map<THREE.Material, THREE.Material>();
  const next = (m: THREE.Material) => {
    if (!isNeon(m.name)) return m;
    let to = done.get(m);
    if (!to) done.set(m, (to = change(m)));
    return to;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(next) : next(mesh.material);
  });
  return done.size > 0;
};

/** Lights the neon of a model that was just loaded, where its file gives it no light of its own. */
export const lightNeon = (asset: string, root: THREE.Object3D) => {
  const any = eachNeon(root, (m) => {
    if (m.emissive && m.color && m.emissive.getHex() === 0 && !m.emissiveMap) {
      m.emissive.copy(m.color);
      m.emissiveMap = m.map;
    }
    if (m.emissive) m.emissiveIntensity = Math.max(1, m.emissiveIntensity ?? 1);
    m.needsUpdate = true;
    return m;
  });
  if (any) lit.add(asset);
  else lit.delete(asset);
};

/** Gives a copy of a model another neon colour, without touching the others. */
export const tintNeon = (root: THREE.Object3D, color: string) =>
  eachNeon(root, (m) => {
    const to = m.clone() as Tintable;
    to.color?.set(color);
    to.emissive?.set(color);
    return to;
  });
