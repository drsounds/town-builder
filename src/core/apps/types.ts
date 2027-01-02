import type { ComponentType } from "react";
import type * as THREE from "three";
import type { Engine } from "../engine/Engine";

// The app ("plugin") contract, the same idea as in drsounds/soarfulness:
// every tool and test mode lives in its own folder under src/apps/<id>/ with
//
//   manifest.json  who the app is and where it shows (AppManifest)
//   app.ts         defineApp({ manifest, icon, createTool?, Panel? })
//   *.ts / *.tsx   one class or component per file
//
// The registry validates the manifests and hands the apps out in order.
// See docs/architecture.md.

export type AppKind =
  /** Draws or edits the town with the pointer. */
  | "tool"
  /** A way to try the town out. */
  | "mode"
  /** A panel behind a button in the top bar. */
  | "panel";

export type AppManifest = {
  /** kebab-case, equal to the folder name under src/apps/. */
  id: string;
  /** Label under the button. */
  name: string;
  version: string;
  description: string;
  kind: AppKind;
  /** For a tool: what the button that starts it says, such as "Draw street". */
  action?: string;
  /** Place in the toolbar, low first. */
  order: number;
  /** Key that selects it, as KeyboardEvent.code. */
  shortcut?: string;
};

/** A pointer on the town, already turned into a ground point. */
export type ToolPointer = {
  point: THREE.Vector3;
  ray: THREE.Raycaster;
  screen: [number, number];
  shift: boolean;
  alt: boolean;
  touch: boolean;
  /** How close counts as "on it", in meters. */
  reach: number;
};

export interface Tool {
  activate?(): void;
  deactivate?(): void;
  /** Return "pan" to let the drag move the camera instead. */
  down?(p: ToolPointer): void | "pan";
  move?(p: ToolPointer): void;
  up?(p: ToolPointer): void;
  /** A tap while the tool isn't armed. Without this, the tap explains how to arm it. */
  tap?(p: ToolPointer): void;
  /** A drawing of several taps is under way. */
  readonly busy?: boolean;
  /** Drops the unfinished drawing. */
  reset?(): void;
  /** Mouse moves without a button. */
  hover?(p: ToolPointer): void;
  /** The gesture turned into something else (a pinch): undo what it started. */
  cancel?(): void;
  /** Return true when the key was used. */
  key?(e: KeyboardEvent): boolean;
  /** The document or the interface state changed. */
  refresh?(): void;
  /** Every frame while the tool is active. */
  tick?(dt: number): void;
}

export type AppDefinition = {
  manifest: AppManifest;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  createTool?: (engine: Engine) => Tool;
  /** The app's options, shown while it is active. */
  Panel?: ComponentType<{ engine: Engine }>;
};

export const defineApp = (def: AppDefinition) => def;
