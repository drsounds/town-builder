import { ChevronDown, ChevronUp, Redo2, Undo2 } from "lucide-react";
import { registry } from "@/core/apps/catalog";
import type { Engine } from "@/core/engine/Engine";
import { town, ui, useStore, type PlayMode } from "@/core/store";
import { kept } from "@/core/kept";
import { saveState } from "@/lib/storage";
import { GlassPanel, HudIconButton } from "./HudControls";
import { ClockPill } from "./ClockPill";
import { DrawButton } from "./DrawButton";
import { InsideBar } from "./InsideBar";
import { Inspector } from "./Inspector";
import { ViewGizmo } from "./ViewGizmo";

/** Whether the tool's options show. Small screens start without them. */
const toolPanel = kept("tool-panel", window.innerHeight > 600 && window.innerWidth > 700);

const SAVE_TEXT = { saved: "Saved", saving: "Saving…", off: "Not saved" };

const pill =
  "ui-surface-strong ui-line-2 ui-ink pointer-events-auto flex h-11 items-center rounded-full border backdrop-blur-md";

/** Everything around the town while building: top bar, modes, tools and panels. */
export const BuildHud = ({ engine }: { engine: Engine }) => {
  const { tool, panel, selection, hint, inside } = useStore(ui);
  const doc = useStore(town);
  const saved = useStore(saveState);
  const open = useStore(toolPanel);
  const setOpen = toolPanel.set;
  const active = registry.get(tool);
  const side = panel ? registry.get(panel) : undefined;
  const TownIcon = registry.get("town")!.icon;
  const ViewIcon = registry.get("view")!.icon;
  const Panel = active?.Panel;
  const Side = side?.Panel;
  const toggle = (p: "town" | "view" | "weather") =>
    ui.patch({ panel: panel === p ? null : p, selection: null });
  const sheet = `max-h-[46dvh] ${inside ? "md:max-h-[calc(100dvh-264px)]" : "md:max-h-[calc(100dvh-210px)]"}`;

  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between"
      style={{
        padding:
          "calc(10px + var(--safe-t)) calc(10px + var(--safe-r)) calc(8px + var(--safe-b)) calc(10px + var(--safe-l))",
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-2 pr-[72px] max-md:landscape:pr-[382px]">
          <div className="flex min-w-0 gap-2">
            <button
              type="button"
              className={`${pill} min-w-0 gap-2 px-3.5`}
              onClick={() => toggle("town")}
              aria-expanded={panel === "town"}
            >
              <TownIcon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              <span className="truncate text-[17px]">{doc.name || "Town"}</span>
              <span className="ui-ink-faint hidden text-[13px] md:inline">{SAVE_TEXT[saved]}</span>
            </button>
            <div className={`${pill} shrink-0 px-1`}>
              <button
                type="button"
                className="p-2.5"
                aria-label="Undo"
                disabled={!town.canUndo}
                onClick={town.undo}
              >
                <Undo2 className="h-5 w-5" />
              </button>
              <button
                type="button"
                className="p-2.5"
                aria-label="Redo"
                disabled={!town.canRedo}
                onClick={town.redo}
              >
                <Redo2 className="h-5 w-5" />
              </button>
            </div>
            <ClockPill className="max-md:hidden" />
          </div>
          {/* On phones the building's own bar needs the room. */}
          <ClockPill className={inside ? "hidden" : "md:hidden"} />
          <InsideBar />
          {hint && (
            <div className="ui-surface-strong ui-ink self-start rounded-lg px-3 py-1.5 text-[15px] tabular-nums">
              {hint}
            </div>
          )}
        </div>
        <div className="absolute right-[calc(4px+var(--safe-r))] flex flex-col items-center gap-2 max-md:landscape:flex-row max-md:landscape:items-start md:[@media(max-height:480px)]:[&_button>span+span]:hidden">
          <ViewGizmo engine={engine} />
          <HudIconButton
            label="View"
            icon={ViewIcon}
            active={panel === "view"}
            onClick={() => toggle("view")}
          />
          {registry.byKind("mode").map(({ manifest: m, icon }) => (
            <HudIconButton
              key={m.id}
              label={m.name}
              hint={m.description}
              icon={icon}
              onClick={() => ui.patch({ mode: m.id as PlayMode, panel: null })}
            />
          ))}
        </div>
      </div>

      {/* Panels: left and right on wide screens, a sheet above the tools on phones. */}
      <div className="flex min-h-0 flex-col gap-2">
        {Side ? (
          <GlassPanel
            title={side!.manifest.name}
            onClose={() => ui.patch({ panel: null })}
            className={`w-full md:absolute md:w-80 ${sheet} ${panel !== "view" ? "md:top-[70px] md:left-[10px]" : "md:top-[14px] md:right-[84px]"}`}
          >
            <Side engine={engine} />
          </GlassPanel>
        ) : selection ? (
          <Inspector
            className={`w-full md:absolute md:top-[14px] md:right-[84px] md:w-80 ${sheet}`}
          />
        ) : null}
        {Panel && (
          <div
            className={`${Side || selection ? "hidden md:flex" : "flex"} min-h-0 flex-col ${panel === "town" || panel === "weather" ? "md:hidden" : ""}`}
          >
            {open ? (
              <GlassPanel
                title={active.manifest.name}
                className={`w-full md:w-80 ${sheet}`}
                onClose={() => setOpen(false)}
              >
                <Panel engine={engine} />
              </GlassPanel>
            ) : null}
          </div>
        )}
        <DrawButton />
        <nav aria-label="Tools" className="flex items-end gap-1 md:justify-center">
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Hide tool options" : "Show tool options"}
            onClick={() => {
              setOpen(panel || selection ? true : !open);
              ui.patch({ panel: null, selection: null });
            }}
            className="ui-surface-strong ui-line-2 ui-ink pointer-events-auto mb-[17px] flex h-11 w-9 shrink-0 items-center justify-center rounded-full border backdrop-blur-md"
          >
            {open ? <ChevronDown className="h-5 w-5" /> : <ChevronUp className="h-5 w-5" />}
          </button>
          <div className="no-bar pointer-events-auto flex gap-0.5 overflow-x-auto overscroll-contain">
            {registry.tools(!!inside).map(({ manifest: m, icon }) => (
              <HudIconButton
                key={m.id}
                label={m.name}
                hint={`${m.description} (${m.shortcut?.replace(/Key|Digit/, "")})`}
                icon={icon}
                active={m.id === tool}
                onClick={() => {
                  // On a phone the options slide up when the active tool is tapped again.
                  if (m.id === tool && !selection && !panel) setOpen(!open);
                  ui.patch({ tool: m.id, selection: null, panel: null });
                }}
              />
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
};
