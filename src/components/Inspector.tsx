import { AlignEndHorizontal, Copy, DoorOpen, Plus, Scissors, Trash2, X } from "lucide-react";
import { useState } from "react";
import { PartFields, partTitle } from "@/apps/inside-select/PartFields";
import { openBuilding } from "@/apps/inside-select/actions";
import { BuildingFields } from "@/apps/building/BuildingFields";
import { JettyFields } from "@/apps/jetty/JettyFields";
import { SHAPE_COLORS } from "@/apps/nodes/NodesPanel";
import { duplicate } from "@/apps/select/SelectTool";
import { gizmoMode } from "@/apps/select/settings";
import { alignBuilding } from "@/core/doc/alignOps";
import { NEON_COLORS, randomLook } from "@/core/doc/objectOps";
import { normalizeRoads, splitEdge } from "@/core/doc/roadOps";
import { setNodeHeight } from "@/core/doc/terrainOps";
import {
  ROAD_TYPES,
  type BridgeStyle,
  type PropValue,
  type RoadType,
  type TownDoc,
  type TownObject,
} from "@/core/doc/types";
import { hasNeon } from "@/core/engine/neon";
import { removeSelection } from "@/core/engine/remove";
import { townSidewalks } from "@/core/geometry/sidewalks";
import { SCENERY, SHAPES } from "@/core/geometry/objects";
import { storeysOf } from "@/core/geometry/buildings";
import { findPart } from "@/core/doc/insideOps";
import { toast, town, ui, useStore } from "@/core/store";
import {
  Button,
  Choice,
  NumberField,
  parseValue,
  Row,
  Slider,
  Stepper,
  Swatches,
  TextField,
  Toggle,
} from "./controls";
import { GlassPanel } from "./HudControls";

const KINDS = {
  object: "Object",
  node: "Street corner",
  edge: "Street",
  walk: "Path",
  water: "Water",
  jetty: "Jetty",
  inside: "Inside",
};
const DEG = 180 / Math.PI;

const edit = (id: string, change: (o: TownObject) => void) =>
  town.edit((d) => {
    const o = d.objects.find((k) => k.id === id);
    if (o) change(o);
  });

const title = (o: TownObject) => {
  switch (o.type) {
    case "building":
      return "Building";
    case "scenery":
      return SCENERY[o.kind]?.label ?? "Scenery";
    case "shape":
      return SHAPES[o.shape].label;
    case "empty":
      return "Empty node";
    case "spawn":
      return o.spawn === "car" ? "Car spawn" : "Player spawn";
    case "model":
      return "Model";
  }
};

const Properties = ({ o }: { o: TownObject }) => {
  const [key, setKey] = useState("");
  const set = (k: string, v: PropValue | undefined) =>
    edit(o.id, (t) => {
      if (v === undefined) delete t.props[k];
      else t.props[k] = v;
    });
  const add = () => {
    const k = key.trim();
    if (!k || k === "__proto__" || k in o.props) return;
    set(k, "");
    setKey("");
  };
  return (
    <Row label="Properties" stack>
      <div className="flex flex-col gap-1.5">
        {Object.entries(o.props).map(([k, v]) => (
          <div key={k} className="flex items-center gap-1.5">
            <span className="ui-ink w-24 shrink-0 truncate text-[15px]" title={k}>
              {k}
            </span>
            <TextField
              label={`Value of ${k}`}
              value={String(v)}
              onChange={(t) => set(k, parseValue(t))}
            />
            <button
              type="button"
              aria-label={`Remove ${k}`}
              className="ui-ink-muted p-2"
              onClick={() => set(k, undefined)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            aria-label="New property"
            placeholder="New property"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="ui-tint-1 ui-ink h-10 w-full min-w-0 rounded-lg border px-2.5 text-[16px] outline-none placeholder:text-white/45"
          />
          <button
            type="submit"
            aria-label="Add property"
            className="ui-tint-1 ui-ink flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
      </div>
    </Row>
  );
};

const ObjectFields = ({ o }: { o: TownObject }) => {
  const mode = useStore(gizmoMode);
  const set = (part: Partial<TownObject>) => edit(o.id, (t) => void Object.assign(t, part));
  const size = (v: number) => Math.max(0.01, v);
  return (
    <>
      {o.type === "building" && (
        <div className="flex flex-col gap-2 pt-1 pb-2">
          <Button
            icon={DoorOpen}
            onClick={() =>
              storeysOf(o).length
                ? openBuilding(o)
                : toast("This building is too small to go inside. Add floors or make it wider.")
            }
          >
            Model inside
          </Button>
          <Button
            icon={AlignEndHorizontal}
            onClick={() => {
              const { objects } = town.get();
              const lines = townSidewalks(town.get());
              const spot = alignBuilding(o, lines, { reach: 25, others: objects });
              if (spot) set(spot);
              else toast("There is no street near this building.");
            }}
          >
            Align with sidewalk
          </Button>
        </div>
      )}
      <Row label="Id" stack>
        <TextField
          id="object-id"
          label="Object id"
          value={o.name}
          onChange={(name) =>
            set({
              name:
                o.type === "spawn" && !name.endsWith("-spawn") ? `${name || o.spawn}-spawn` : name,
            })
          }
        />
      </Row>
      <Row label="Handles" stack>
        <Choice
          value={mode}
          options={[
            ["drag", "Drag"],
            ["translate", "Move"],
            ["rotate", "Turn"],
            ["scale", "Scale"],
          ]}
          onChange={(m) => {
            ui.patch({ tool: "select", selection: ui.get().selection });
            ui.patch({ selection: { kind: "object", id: o.id } });
            gizmoMode.set(m);
          }}
        />
      </Row>
      <Row label="Position" stack>
        <div className="flex gap-1.5">
          <NumberField label="x" value={o.x} onChange={(x) => set({ x })} />
          <NumberField label="Height" value={o.y} onChange={(y) => set({ y })} />
          <NumberField label="z" value={o.z} onChange={(z) => set({ z })} />
        </div>
      </Row>
      <Row label="Turn">
        <Slider
          value={Math.round((((o.ry * DEG) % 360) + 360) % 360)}
          min={0}
          max={360}
          step={5}
          unit="°"
          onStart={town.beginStroke}
          onEnd={town.endStroke}
          onChange={(v) => set({ ry: v / DEG })}
        />
      </Row>
      <Row label="Size" stack>
        <div className="flex gap-1.5">
          <NumberField label="x" value={o.sx} onChange={(v) => set({ sx: size(v) })} />
          <NumberField label="y" value={o.sy} onChange={(v) => set({ sy: size(v) })} />
          <NumberField label="z" value={o.sz} onChange={(v) => set({ sz: size(v) })} />
          <NumberField
            label="All"
            value={(o.sx + o.sy + o.sz) / 3}
            onChange={(v) => {
              const k = size(v) / ((o.sx + o.sy + o.sz) / 3);
              set({ sx: o.sx * k, sy: o.sy * k, sz: o.sz * k });
            }}
          />
        </div>
      </Row>
      {o.type === "building" && (
        <>
          <BuildingFields
            value={o}
            onChange={set}
            onStyle={(style) => set({ ...randomLook(style, Math.random), floors: o.floors })}
          />
          <div className="py-2">
            <Button onClick={() => set(randomLook(o.style, Math.random))}>Another look</Button>
          </div>
        </>
      )}
      {o.type === "shape" && (
        <Row label="Colour">
          <Swatches
            value={o.color}
            colors={SHAPE_COLORS}
            label="Shape colour"
            onChange={(color) => set({ color })}
          />
        </Row>
      )}
      {o.type === "model" && hasNeon(o.asset) && (
        <>
          <Toggle
            label="Own neon colour"
            value={!!o.neon}
            onChange={(on) => set({ neon: on ? NEON_COLORS[0] : undefined })}
          />
          {o.neon && (
            <Row label="Neon">
              <Swatches
                value={o.neon}
                colors={NEON_COLORS}
                label="Neon colour"
                onChange={(neon) => set({ neon })}
              />
            </Row>
          )}
        </>
      )}
      <Properties o={o} />
    </>
  );
};

const EdgeFields = ({ doc, id }: { doc: TownDoc; id: string }) => {
  const e = doc.edges[id];
  const [a, b] = [doc.nodes[e.a], doc.nodes[e.b]];
  const raise = (v: number) =>
    town.edit((d) => {
      setNodeHeight(d, e.a, d.nodes[e.a].y + v);
      setNodeHeight(d, e.b, d.nodes[e.b].y + v);
      normalizeRoads(d);
    });
  const length = Math.hypot(a.x - b.x, a.z - b.z);
  return (
    <>
      <Row label="Type" stack>
        <Choice
          value={e.type}
          options={(Object.keys(ROAD_TYPES) as RoadType[]).map((t) => [
            t,
            ROAD_TYPES[t].label.split(",")[0],
          ])}
          onChange={(type) => town.edit((d) => void (d.edges[id].type = type))}
        />
      </Row>
      <Row label="Bridge" stack>
        <Choice<BridgeStyle | "none">
          value={e.bridge ?? "none"}
          options={[
            ["none", "Plain"],
            ["arch", "Arch"],
            ["suspension", "Suspension"],
          ]}
          onChange={(v) =>
            town.edit((d) => {
              if (v === "none") delete d.edges[id].bridge;
              else d.edges[id].bridge = v;
            })
          }
        />
      </Row>
      <Row label="Height">
        <Stepper
          value={(a.y + b.y) / 2}
          min={-60}
          max={100}
          step={0.5}
          unit=" m"
          onChange={(v) => raise(v - (a.y + b.y) / 2)}
        />
      </Row>
      <p className="ui-ink-muted py-2 text-[14px]">
        {length.toFixed(0)} m long, slope {((Math.abs(a.y - b.y) / length) * 100).toFixed(0)} %
      </p>
      <Button
        icon={Scissors}
        onClick={() => {
          let node = "";
          town.edit((d) => void (node = splitEdge(d, id, 0.5).id));
          ui.patch({ selection: { kind: "node", id: node } });
        }}
      >
        Add a corner in the middle
      </Button>
    </>
  );
};

const NodeFields = ({ doc, id }: { doc: TownDoc; id: string }) => {
  const n = doc.nodes[id];
  const change = (f: (d: TownDoc) => void) =>
    town.edit((d) => {
      f(d);
      normalizeRoads(d);
    });
  return (
    <>
      <Row label="Ground height">
        <Stepper
          value={n.g}
          min={-60}
          max={100}
          step={0.5}
          unit=" m"
          onChange={(v) =>
            change((d) => {
              d.nodes[id].y += v - d.nodes[id].g;
              d.nodes[id].g = v;
            })
          }
        />
      </Row>
      <Row label="Above ground">
        <Stepper
          value={n.y - n.g}
          min={-30}
          max={60}
          step={0.5}
          unit=" m"
          onChange={(v) => change((d) => void (d.nodes[id].y = d.nodes[id].g + v))}
        />
      </Row>
      <p className="ui-ink-muted py-2 text-[14px] leading-snug">
        Ground height slopes the streets and blocks around this corner. Above ground makes a
        skyroad, below zero a tunnel.
      </p>
    </>
  );
};

/** Edits whatever is selected. */
export const Inspector = ({ className }: { className?: string }) => {
  const s = useStore(ui, (u) => u.selection);
  const doc = useStore(town);
  if (!s) return null;
  const o = s.kind === "object" ? doc.objects.find((k) => k.id === s.id) : undefined;
  const walk = s.kind === "walk" ? doc.walks.find((k) => k.id === s.id) : undefined;
  const water = s.kind === "water" ? doc.waters.find((k) => k.id === s.id) : undefined;
  const jetty = s.kind === "jetty" ? doc.jetties.find((k) => k.id === s.id) : undefined;
  const host = doc.objects.find((k) => k.id === ui.get().inside?.id);
  const open = s.kind === "inside" && host?.type === "building" ? host : undefined;
  const there =
    o ??
    (open && findPart(open, s.id)) ??
    walk ??
    water ??
    jetty ??
    (s.kind === "node" ? doc.nodes[s.id] : s.kind === "edge" ? doc.edges[s.id] : undefined);
  if (!there) return null;
  return (
    <GlassPanel
      title={o ? title(o) : open ? partTitle(open, s.id) : KINDS[s.kind]}
      onClose={() => ui.patch({ selection: null })}
      className={className}
    >
      {o && <ObjectFields key={o.id} o={o} />}
      {open && <PartFields key={s.id} b={open} id={s.id} />}
      {s.kind === "edge" && <EdgeFields doc={doc} id={s.id} />}
      {s.kind === "node" && <NodeFields doc={doc} id={s.id} />}
      {walk && (
        <>
          <Row label="Surface" stack>
            <Choice
              value={walk.surface}
              options={[
                ["paving", "Brick"],
                ["gravel", "Gravel"],
                ["planks", "Planks"],
              ]}
              onChange={(v) =>
                town.edit((d) => void (d.walks.find((k) => k.id === s.id)!.surface = v))
              }
            />
          </Row>
          <Row label="Width">
            <Slider
              value={walk.width}
              min={1}
              max={10}
              step={0.2}
              unit=" m"
              onStart={town.beginStroke}
              onEnd={town.endStroke}
              onChange={(v) =>
                town.edit((d) => void (d.walks.find((k) => k.id === s.id)!.width = v))
              }
            />
          </Row>
        </>
      )}
      {jetty && (
        <JettyFields
          value={jetty}
          onStart={town.beginStroke}
          onEnd={town.endStroke}
          onChange={(part) =>
            town.edit(
              (d) =>
                void Object.assign(
                  d.jetties.find((k) => k.id === s.id)!,
                  part,
                ),
            )
          }
        />
      )}
      {water && (
        <>
          {water.kind === "river" && (
            <Row label="Width">
              <Slider
                value={water.width}
                min={3}
                max={80}
                step={1}
                unit=" m"
                onStart={town.beginStroke}
                onEnd={town.endStroke}
                onChange={(v) =>
                  town.edit((d) => void (d.waters.find((k) => k.id === s.id)!.width = v))
                }
              />
            </Row>
          )}
          <Row label="Below bank">
            <Slider
              value={water.drop}
              min={0.2}
              max={10}
              step={0.2}
              unit=" m"
              onStart={town.beginStroke}
              onEnd={town.endStroke}
              onChange={(v) =>
                town.edit((d) => void (d.waters.find((k) => k.id === s.id)!.drop = v))
              }
            />
          </Row>
        </>
      )}
      <div className="flex gap-2 pt-2">
        {o && (
          <Button icon={Copy} onClick={() => duplicate(s)}>
            Duplicate
          </Button>
        )}
        <Button icon={Trash2} danger onClick={() => removeSelection(s)}>
          Delete
        </Button>
      </div>
    </GlassPanel>
  );
};
