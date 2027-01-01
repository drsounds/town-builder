import type { Tool, ToolPointer } from "@/core/apps/types";
import type { Engine } from "@/core/engine/Engine";
import { removeSelection } from "@/core/engine/remove";
import { highlight, pickAt } from "@/core/engine/selection";
import { town } from "@/core/store";

export class EraseTool implements Tool {
  private down_ = false;
  constructor(private readonly engine: Engine) {}
  hover = (p: ToolPointer) => highlight(this.engine, pickAt(this.engine, p, false), "#ff5a4d");
  down(p: ToolPointer) {
    this.down_ = true;
    town.beginStroke();
    removeSelection(pickAt(this.engine, p, false));
  }
  move(p: ToolPointer) {
    if (!this.down_) return;
    // While sweeping only objects go: a slip shouldn't take a street along.
    const s = pickAt(this.engine, p, false);
    if (s?.kind === "object") removeSelection(s);
  }
  up() {
    this.down_ = false;
    town.endStroke();
    this.engine.overlay.clearOutline();
  }
  cancel() {
    this.down_ = false;
    town.cancelStroke();
  }
  deactivate() {
    if (this.down_) this.up();
  }
}
