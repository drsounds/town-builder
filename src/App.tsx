import { useEffect, useRef, useState } from "react";
import { BuildHud } from "@/components/BuildHud";
import { PlayHud } from "@/components/PlayHud";
import { registry } from "@/core/apps/catalog";
import { Engine } from "@/core/engine/Engine";
import { sampleTown } from "@/core/doc/sample";
import { toast, town, ui, useStore, type PlayMode, type Ui } from "@/core/store";
import { loadAssets } from "@/lib/assets";
import { keepSettings, loadSession, resumePlay, resumeWork, startKeeping } from "@/lib/session";
import { cleanAssets, loadTown, saveState, startAutosave } from "@/lib/storage";
import { openFile } from "@/lib/townActions";

const Toast = () => {
  const t = useStore(ui, (u) => u.toast);
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => ui.get().toast?.id === t.id && ui.patch({ toast: null }), 3200);
    return () => clearTimeout(timer);
  }, [t]);
  return (
    <div
      role="status"
      className="pointer-events-none absolute inset-x-0 top-[calc(64px+var(--safe-t))] flex justify-center px-20"
    >
      {t && (
        <div className="ui-surface-strong ui-ink rounded-xl px-4 py-2 text-center text-[15px] leading-snug shadow-lg">
          {t.text}
        </div>
      )}
    </div>
  );
};

/** Number and letter keys for tools, modes and panels. */
const onShortcut = (e: KeyboardEvent) => {
  if (
    e.code === "KeyM" &&
    !(e.ctrlKey || e.metaKey || e.altKey || e.repeat) &&
    !(e.target instanceof HTMLElement && e.target.closest("input, textarea, select"))
  )
    return ui.patch({ sound: !ui.get().sound });
  if (ui.get().mode !== "build" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
  const shown = [
    ...registry.tools(!!ui.get().inside),
    ...registry.byKind("mode"),
    ...registry.byKind("panel"),
  ];
  const m = shown.find((a) => a.manifest.shortcut === e.code)?.manifest;
  if (!m) return;
  if (m.kind === "tool") ui.patch({ tool: m.id, selection: null, panel: null });
  else if (m.kind === "mode") ui.patch({ mode: m.id as PlayMode, panel: null });
  else ui.patch({ panel: ui.get().panel === m.id ? null : (m.id as Ui["panel"]) });
};

export const App = () => {
  const mount = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [problem, setProblem] = useState("");
  const mode = useStore(ui, (u) => u.mode);

  useEffect(() => {
    let live = true;
    let made: Engine | null = null;
    let stopSaving = () => {};
    let stopKeeping = () => {};
    const stopSettings = keepSettings();
    (async () => {
      let failed = false;
      const saved = await loadTown().catch(() => {
        failed = true;
        saveState.set("off");
        return null;
      });
      if (!live) return;
      town.init(saved ?? sampleTown());
      try {
        made = new Engine(mount.current!, registry);
      } catch {
        setProblem(
          "This browser can't show 3D graphics. Turn on hardware acceleration, or try another browser.",
        );
        return;
      }
      // A handle for browser tests and the console, in development only.
      if (import.meta.env.DEV) Object.assign(window, { engine: made, town, ui });
      made.frameTown();
      // Where you were only makes sense in the same town.
      const last = saved && loadSession(registry);
      if (last) resumeWork(made, last);
      setEngine(made);
      stopSaving = startAutosave(!failed);
      const missing = await loadAssets(made.view, town.get());
      if (!live) return;
      // After the models, since you may stand on one.
      if (last) resumePlay(made, last);
      stopKeeping = startKeeping(made);
      if (missing.length) toast(`Missing models: ${missing.join(", ")}`);
      cleanAssets(town.get().assets.map((a) => a.id)).catch(() => {});
    })();
    window.addEventListener("keydown", onShortcut);
    return () => {
      live = false;
      window.removeEventListener("keydown", onShortcut);
      stopKeeping();
      stopSettings();
      stopSaving();
      made?.dispose();
    };
  }, []);

  return (
    <main
      className="relative h-full w-full overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f && engine && mode === "build") void openFile(engine, f);
      }}
    >
      <div ref={mount} className="absolute inset-0" />
      {engine && (mode === "build" ? <BuildHud engine={engine} /> : <PlayHud engine={engine} />)}
      <Toast />
      {problem && (
        <p className="ui-surface-strong absolute inset-x-6 top-1/3 mx-auto max-w-md rounded-2xl p-5 text-center text-lg">
          {problem}
        </p>
      )}
    </main>
  );
};
