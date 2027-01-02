const LONGEST = 384;

/** A picture file as a small data: URL, which is saved with the town. */
export const readPicture = async (file: File) => {
  const img = await createImageBitmap(file);
  const k = Math.min(1, LONGEST / Math.max(img.width, img.height));
  const el = document.createElement("canvas");
  el.width = Math.max(1, Math.round(img.width * k));
  el.height = Math.max(1, Math.round(img.height * k));
  const c = el.getContext("2d")!;
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, el.width, el.height);
  c.drawImage(img, 0, 0, el.width, el.height);
  img.close();
  return { image: el.toDataURL("image/jpeg", 0.82), ratio: el.width / el.height };
};
