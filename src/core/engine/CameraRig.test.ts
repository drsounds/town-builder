import { expect, test } from "bun:test";
import * as THREE from "three";
import { CameraRig, type Side } from "./CameraRig";

/** Where the camera stands from what it looks at, as a unit vector. */
const from = (rig: CameraRig) => {
  rig.jump();
  rig.update(1);
  return rig.camera.position.clone().sub(rig.target).normalize();
};

test("looks from each axis, and from across when pressed again", () => {
  const sides: [Side, number, number][] = [
    ["x", 1, 0],
    ["-x", -1, 0],
    ["z", 0, 1],
    ["-z", 0, -1],
  ];
  for (const [side, x, z] of sides) {
    const rig = new CameraRig(new THREE.PerspectiveCamera());
    rig.azimuth = 20;
    rig.lookFrom(side);
    expect(Math.abs(rig.azimuth - 20)).toBeLessThanOrEqual(Math.PI);
    expect(from(rig).dot(new THREE.Vector3(x, 0, z))).toBeGreaterThan(0.99);
    rig.lookFrom(side);
    expect(from(rig).dot(new THREE.Vector3(-x, 0, -z))).toBeGreaterThan(0.99);
    rig.lookFrom(side);
    expect(from(rig).dot(new THREE.Vector3(x, 0, z))).toBeGreaterThan(0.99);
  }
});

test("looks from above with the map straight, then at an angle again", () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera());
  rig.lookFrom("y");
  expect(from(rig).y).toBeGreaterThan(0.99);
  expect(rig.azimuth % (Math.PI / 2)).toBeCloseTo(0);
  rig.lookFrom("y");
  expect(from(rig).y).toBeCloseTo(Math.cos(0.85));
});
