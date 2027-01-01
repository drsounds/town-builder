import { unzipSync, zipSync } from "three/examples/jsm/libs/fflate.module.js";

// Saving works in a plain browser tab and inside a Claude artifact, where the
// page may not start downloads itself but can hand files to its viewer. That
// route doesn't take .glb, so there the file goes into a .zip, and opening a
// file looks inside .zip files too.

type Downloads = { save(f: { filename: string; data: Blob }): Promise<unknown> };
type Host = { use(name: string): Promise<unknown> };
const host = () => (window as { claude?: Partial<Host> }).claude;

export const saveFile = async (name: string, data: Uint8Array | string, type: string) => {
  const blob = new Blob([data as BlobPart], { type });
  const claude = host();
  if (claude?.use) {
    const downloads = (await claude.use("downloads")) as Downloads | null;
    if (!downloads)
      throw new Error("This view can't save files. Open the town in a browser tab instead.");
    const zip = name.endsWith(".glb");
    try {
      await downloads.save(
        zip
          ? {
              filename: `${name}.zip`,
              data: new Blob([zipSync({ [name]: data as Uint8Array }, { level: 6 }) as BlobPart]),
            }
          : { filename: name, data: blob },
      );
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "declined") return false;
      throw new Error("The file could not be saved here.");
    }
    return true;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
};

/** A picked or dropped file, unpacked if it is a .zip around a .glb or .json. */
export const readFile = async (file: File): Promise<{ name: string; data: Uint8Array }> => {
  const data = new Uint8Array(await file.arrayBuffer());
  if (!/\.zip$/i.test(file.name)) return { name: file.name, data };
  const entry = Object.entries(
    unzipSync(data, { filter: (f: { name: string }) => /\.(glb|json)$/i.test(f.name) }),
  )[0];
  if (!entry) throw new Error("There is no .glb or .json in that .zip.");
  return { name: entry[0].split("/").pop()!, data: entry[1] as Uint8Array };
};

export const pickFile = (accept: string) =>
  new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });

export const fileName = (town: string) =>
  town
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "town";
