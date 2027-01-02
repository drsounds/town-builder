import { expect, test } from "bun:test";
import * as THREE from "three";
import { hasNeon, isNeon, lightNeon, tintNeon } from "./neon";

test("neon is known by its material's name, as in soarfulness", () => {
  for (const n of ["sign-neon", "Tube-NEON", "tube-neon.002"]) expect(isNeon(n)).toBe(true);
  for (const n of ["neon", "neon-sign", "my-neon-wall", ""]) expect(isNeon(n)).toBe(false);
});

test("a model's neon shines, and a copy can have another colour", () => {
  const tube = new THREE.MeshStandardMaterial({ name: "tube-neon", color: "#00ff00" });
  const wall = new THREE.MeshStandardMaterial({ name: "wall", color: "#888888" });
  const model = new THREE.Group();
  model.add(new THREE.Mesh(undefined, tube), new THREE.Mesh(undefined, [wall, tube]));
  lightNeon("a1", model);
  expect(hasNeon("a1")).toBe(true);
  expect(tube.emissive.getHexString()).toBe("00ff00");

  const copy = model.clone(true);
  tintNeon(copy, "#ff00ff");
  const pair = (copy.children[1] as THREE.Mesh).material as THREE.MeshStandardMaterial[];
  expect(pair[0]).toBe(wall);
  expect(pair[1].emissive.getHexString()).toBe("ff00ff");
  expect((copy.children[0] as THREE.Mesh).material).toBe(pair[1]);
  expect(tube.emissive.getHexString()).toBe("00ff00");

  lightNeon("a2", new THREE.Mesh(undefined, wall));
  expect(hasNeon("a2")).toBe(false);
});
