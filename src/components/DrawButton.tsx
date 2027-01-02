import { Repeat } from "lucide-react";
import { registry } from "@/core/apps/catalog";
import { isDrawing, ui, useStore } from "@/core/store";

const pill =
  "pointer-events-auto flex h-11 items-center gap-2 rounded-full border px-4 text-[16px] leading-none whitespace-nowrap backdrop-blur-md select-none";
const look = (on: boolean) => (on ? "ui-on" : "ui-surface-strong ui-line-2 ui-ink");

/** Arms the picked tool. Until then, drags move the view. */
export const DrawButton = () => {
  const { tool, armed, shift } = useStore(ui);
  const app = registry.get(tool);
  if (!app) return null;
  const Icon = app.icon;
  const on = isDrawing({ ...ui.get(), armed, shift });
  return (
    <div className="flex shrink-0 justify-end gap-2 md:justify-center">
      {armed !== "off" && (
        <button
          type="button"
          aria-pressed={armed === "keep"}
          title="Stay on for several in a row, like holding Shift"
          onClick={() => ui.patch({ armed: armed === "keep" ? "once" : "keep" })}
          className={`${pill} ${look(armed === "keep")}`}
        >
          <Repeat className="h-5 w-5 shrink-0" strokeWidth={1.8} />
          Keep on
        </button>
      )}
      <button
        type="button"
        aria-pressed={on}
        title="Press, then draw on the town (F). Hold Shift to draw several. Alt straightens lines."
        onClick={() => ui.patch({ armed: armed === "off" ? "once" : "off" })}
        className={`${pill} ${look(on)}`}
      >
        <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
        {app.manifest.action}
      </button>
    </div>
  );
};
