import { buildTown } from "../geometry/buildTown";
import { addObject, autoBuild, type Mix } from "./objectOps";
import { addBridge, addRoad, type RoadPoint } from "./roadOps";
import { sculpt } from "./terrainOps";
import { emptyTown, IDENTITY, newId, type Surface, type TownDoc, type V2 } from "./types";
import { inMulti } from "../geometry/poly";

const P = (x: number, z: number, above = 0, g = 0): RoadPoint => ({ x, z, y: g + above, g });

/**
 * The town that greets new players: a grid with a river, a hill, a skyroad and
 * a tunnel. Made with the same operations as the tools.
 */
export const sampleTown = (): TownDoc => {
  const d = emptyTown("Harbour Town");
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Downtown, west of the river, and a smaller grid east of it.
  for (const z of [-120, -40, 40, 120])
    addRoad(d, [P(-200, z), P(-30, z)], z === 40 ? "avenue" : "street");
  for (const x of [-200, -115, -30]) addRoad(d, [P(x, -120), P(x, 120)], "street");
  for (const z of [-120, -40, 40, 120])
    addRoad(d, [P(60, z), P(200, z)], z === 40 ? "avenue" : "street");
  for (const x of [60, 130, 200]) addRoad(d, [P(x, -120), P(x, 120)], "street");

  // The river, and one of each way across.
  d.waters.push({
    id: newId("w"),
    kind: "river",
    points: [
      [20, -230],
      [12, -120],
      [18, -30],
      [12, 60],
      [18, 150],
      [26, 260],
    ],
    width: 42,
    drop: 1.1,
  });
  addRoad(d, [P(-30, 40), P(60, 40)], "avenue");
  addBridge(d, P(-30, -40), P(60, -40), 3, "street", "arch");
  addBridge(d, P(-30, 120), P(60, 120), 4, "street", "suspension");

  // A skyroad over downtown, touching down at both ends.
  addRoad(
    d,
    [
      P(-290, -80),
      P(-240, -80, 3.5),
      P(-212, -80, 7.5),
      P(-158, -80, 7.5),
      P(-98, -80, 7.5),
      P(-60, -80, 7.5),
      P(-14, -80, 7.5),
      P(44, -80, 7.5),
      P(95, -80, 7.5),
      P(165, -80, 7.5),
      P(215, -80, 7.5),
      P(246, -80, 3.5),
      P(290, -80),
    ],
    "road",
  );
  addRoad(d, [P(-290, -80), P(-290, 0), P(-200, 40)], "road");
  addRoad(d, [P(290, -80), P(290, 0), P(200, 40)], "road");

  // A tunnel under the river, in the south.
  addRoad(
    d,
    [
      P(-115, 120),
      P(-115, 172),
      P(-96, 190),
      P(-46, 190, -8),
      P(12, 190, -8.5),
      P(70, 190, -8),
      P(120, 190),
      P(130, 172),
      P(130, 120),
    ],
    "street",
  );

  // The hill in the north-west, with its streets going over it.
  let built = buildTown(d);
  const height = (x: number, z: number) => built.ground.at(x, z) ?? built.surface.at(x, z) ?? 0;
  addRoad(d, [P(-200, -120), P(-200, -200), P(-115, -200), P(-115, -120)], "street");
  built = buildTown(d);
  sculpt(d, { x: -165, z: -190, radius: 75, hardness: 0.35 }, "raise", 9, height);

  const find = (at: V2) => built.regions.find((r) => r.loop && inMulti(at, r.poly));
  const block = (at: V2, mix: Mix | null, surface: Surface = "grass", lift = 0) => {
    d.fills.push({ id: newId("f"), x: at[0], z: at[1], surface, lift });
    const r = find(at);
    if (r && mix) autoBuild(d, r, mix, rnd);
  };
  // The park comes first, so that no building lands on its paths.
  d.walks.push(
    {
      id: newId("k"),
      points: [
        [-106, -32],
        [-72, 0],
        [-39, 29],
      ],
      width: 2.6,
      surface: "paving",
    },
    {
      id: newId("k"),
      points: [
        [-39, -32],
        [-72, 0],
        [-106, 29],
      ],
      width: 2.6,
      surface: "paving",
    },
    {
      id: newId("k"),
      points: [
        [69, -108],
        [90, -98],
        [121, -50],
      ],
      width: 2,
      surface: "gravel",
    },
  );
  d.waters.push({
    id: newId("w"),
    kind: "area",
    points: [
      [-62, -24],
      [-50, -26],
      [-42, -18],
      [-44, -8],
      [-56, -10],
      [-63, -16],
    ],
    width: 0,
    drop: 0.45,
  });
  d.jetties.push({
    id: newId("j"),
    points: [
      [46, 4],
      [27, 4],
    ],
    width: 2.6,
    height: 0.5,
    ladders: 2,
    stairs: "left",
  });
  built = buildTown(d);
  block([-157, 0], "downtown", "paving");
  block([-157, 84], "old-town");
  block([-72, 84], "old-town");
  block([-157, -62], "downtown", "paving");
  block([-72, -100], "downtown", "paving");
  block([95, 0], "old-town");
  block([165, 0], "houses", "grass");
  block([95, 84], "industry", "parking");
  block([165, 84], "houses");
  block([165, -100], "houses", "grass", 1.2);
  block([-157, -160], "houses");

  const put = (kind: string, x: number, z: number, ry = 0) =>
    addObject(d, { ...IDENTITY, type: "scenery", kind, name: "", props: {}, x, z, ry });
  put("fountain", -72, 2);
  for (const [x, z] of [
    [-98, -10],
    [-96, 10],
    [-85, 24],
    [-60, 22],
    [-48, 8],
    [-84, -24],
    [-100, 24],
    [-68, -28],
    [-36.5, 25],
  ])
    put(rnd() > 0.5 ? "tree" : "birch", x, z, rnd() * 6);
  for (const [x, z, r] of [
    [-80, -4, 0],
    [-66, 10, 2.4],
    [-88, 12, 1],
  ])
    put("bench", x, z, r);
  put("kiosk", -60, 8, 0.8);
  for (const [x, z] of [
    [76, -60],
    [84, -72],
    [110, -64],
    [104, -100],
    [74, -86],
    [116, -108],
    [96, -56],
  ])
    put(rnd() > 0.4 ? "pine" : "birch", x, z, rnd() * 6);
  for (const x of [-180, -140, -95, -55])
    for (const s of [-1, 1]) put("lamp", x, 40 + s * 7.5, s > 0 ? Math.PI / 2 : -Math.PI / 2);
  for (const x of [80, 110, 150, 180])
    for (const s of [-1, 1]) put("lamp", x, 40 + s * 7.5, s > 0 ? Math.PI / 2 : -Math.PI / 2);
  for (const z of [-100, -60, -15, 15, 70, 100])
    for (const x of [-115, 130]) put("lamp", x + 4.1, z, Math.PI);
  put("busstop", -72, 49.2, Math.PI / 2);
  put("hydrant", -33.9, 10);
  put("boat", 22, 12, 1.5);
  put("boat", 8, -92, 1.7);
  for (let i = 0; i < 26; i++) {
    const [x, z] = [-280 + rnd() * 560, rnd() > 0.5 ? -215 - rnd() * 60 : 215 + rnd() * 60];
    if (Math.abs(x - 20) > 45) put(rnd() > 0.5 ? "pine" : "tree", x, z, rnd() * 6);
  }
  addObject(d, {
    ...IDENTITY,
    type: "spawn",
    spawn: "car",
    name: "car-spawn",
    props: {},
    x: -72,
    z: 43.5,
    ry: 0,
  });
  addObject(d, {
    ...IDENTITY,
    type: "spawn",
    spawn: "player",
    name: "player-spawn",
    props: {},
    x: -74,
    z: 47.6,
    ry: Math.PI / 2,
  });
  addObject(d, {
    ...IDENTITY,
    type: "empty",
    name: "town-square",
    props: { event: "market", open: true },
    x: -72,
    z: 10,
  });
  return d;
};
