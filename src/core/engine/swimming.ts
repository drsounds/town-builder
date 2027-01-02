import * as THREE from "three";
import type { Building, V2 } from "../doc/types";
import type { WaterBody } from "../geometry/buildTown";
import { floorsOf } from "../geometry/buildings";
import { FURNITURE } from "../geometry/furniture";
import { floorOf, fromPart, poolLevels } from "../geometry/interior";
import type { Ladder } from "../geometry/jetty";
import { ladderFoot, poolLadders } from "../geometry/pool";
import { boxOf } from "../geometry/poly";

/** The pools in buildings as water of the town, with every ladder there, diving towers' too. */
export const swimmingIn = (buildings: { b: Building; matrix: THREE.Matrix4 }[]) => {
  const waters: WaterBody[] = [];
  const ladders: Ladder[] = [];
  for (const { b, matrix } of buildings) {
    if (!b.interior) continue;
    const at = ([x, z]: V2, y: number) => new THREE.Vector3(x, y, z).applyMatrix4(matrix);
    const ladder = (p: V2, out: V2, bottom: number, top: number) => {
      const foot = at(p, top);
      const d = at([p[0] + out[0], p[1] + out[1]], top).sub(foot);
      const l = Math.hypot(d.x, d.z) || 1;
      ladders.push({
        p: [foot.x, foot.z],
        out: [d.x / l, d.z / l],
        bottom: at(p, bottom).y,
        top: foot.y,
      });
    };
    for (const p of b.interior.pools) {
      if (!floorsOf(b)[p.level]) continue;
      const h = poolLevels(b, p);
      const ring = p.points.map((q): V2 => {
        const { x, z } = at(q, h.water);
        return [x, z];
      });
      const [y, bed] = [h.water, h.bed].map((v) => at(p.points[0], v).y);
      waters.push({ poly: [[ring]], box: boxOf(ring), y, bed, indoors: true });
      for (const l of poolLadders(p.points)) ladder(l.p, l.out, ladderFoot(h), h.top + 0.02);
    }
    for (const o of b.interior.items) {
      const s = floorsOf(b)[o.level];
      if (!s) continue;
      const y = floorOf(s) + o.y;
      for (const l of FURNITURE[o.kind]?.ladders ?? [])
        ladder(
          fromPart(o, [l.x, l.side]),
          [-Math.cos(o.ry), Math.sin(o.ry)],
          y + l.low,
          y + l.high,
        );
    }
  }
  return { waters, ladders };
};
