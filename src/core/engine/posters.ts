import * as THREE from "three";
import type { PosterDesign } from "../doc/types";

// Posters and signs, painted on a canvas from the design in their key
// (posterKey in geometry/interior.ts).

type Ctx = CanvasRenderingContext2D;
type Art = { c: Ctx; w: number; h: number; text: string; color: string; ink: string };

const FONT = '"Bungalow Sans"';

/** Words on as few lines as they fit, as large as they fit. */
const write = ({ c, text, ink }: Art, x: number, y: number, w: number, h: number) => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;
  let best = { size: 0, lines: [text] };
  for (let n = 1; n <= Math.min(4, words.length); n++) {
    const lines: string[] = [];
    const per = text.length / n;
    for (const word of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && (last.length + word.length / 2 < per || lines.length === n))
        lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    c.font = `100px ${FONT}, sans-serif`;
    const wide = Math.max(...lines.map((l) => c.measureText(l).width));
    const size = Math.min((w / wide) * 100, h / (lines.length * 1.05));
    if (size > best.size) best = { size, lines };
  }
  c.font = `${best.size}px ${FONT}, sans-serif`;
  c.fillStyle = ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  best.lines.forEach((l, i) =>
    c.fillText(l, x + w / 2, y + h / 2 + (i - (best.lines.length - 1) / 2) * best.size * 1.05),
  );
};
const poly = (c: Ctx, color: string, pts: [number, number][]) => {
  c.fillStyle = color;
  c.beginPath();
  for (const p of pts) c.lineTo(...p);
  c.fill();
};
const disc = (c: Ctx, color: string, x: number, y: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
const caption = (a: Art) => {
  if (a.text) write(a, a.w * 0.08, a.h * 0.8, a.w * 0.84, a.h * 0.16);
};

const ART: Record<PosterDesign, (a: Art) => void> = {
  text: (a) => {
    const { c, w, h } = a;
    const b = Math.min(w, h) * 0.05;
    c.strokeStyle = a.ink;
    c.lineWidth = b * 0.6;
    c.strokeRect(b, b, w - 2 * b, h - 2 * b);
    write(a, b * 3, b * 2.5, w - 6 * b, h - 5 * b);
  },
  neon: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#15151b";
    c.fillRect(0, 0, w, h);
    c.shadowColor = a.color;
    c.shadowBlur = h * 0.12;
    const ink = a.color;
    for (let i = 0; i < 2; i++) write({ ...a, ink }, w * 0.08, h * 0.12, w * 0.84, h * 0.76);
    c.shadowBlur = h * 0.05;
    c.strokeStyle = a.ink;
    c.lineWidth = h * 0.03;
    c.beginPath();
    c.roundRect(w * 0.03, h * 0.07, w * 0.94, h * 0.86, h * 0.12);
    c.stroke();
  },
  exit: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#16804a";
    c.fillRect(0, 0, w, h);
    // A figure running through a door.
    const s = h;
    c.fillStyle = "#ffffff";
    c.fillRect(s * 0.62, s * 0.14, s * 0.34, s * 0.72);
    disc(c, "#ffffff", s * 0.42, s * 0.24, s * 0.08);
    c.strokeStyle = "#ffffff";
    c.lineWidth = s * 0.09;
    c.lineCap = "round";
    const line = (...p: number[]) => {
      c.beginPath();
      for (let i = 0; i < p.length; i += 2) c.lineTo(p[i] * s, p[i + 1] * s);
      c.stroke();
    };
    line(0.38, 0.38, 0.33, 0.58, 0.46, 0.68, 0.44, 0.84);
    line(0.33, 0.58, 0.24, 0.7, 0.12, 0.7);
    line(0.38, 0.4, 0.52, 0.48);
    line(0.37, 0.4, 0.2, 0.46);
    write({ ...a, ink: "#ffffff" }, s * 1.05, h * 0.15, w - s * 1.15, h * 0.7);
  },
  arrow: (a) => {
    const { c, w, h, ink } = a;
    const y = a.text ? h * 0.32 : h * 0.5;
    const r = Math.min(w * 0.3, h * (a.text ? 0.2 : 0.32));
    c.fillStyle = ink;
    c.fillRect(w / 2 - r, y - r * 0.28, r * 1.2, r * 0.56);
    poly(c, ink, [
      [w / 2 + r * 0.1, y - r * 0.85],
      [w / 2 + r, y],
      [w / 2 + r * 0.1, y + r * 0.85],
    ]);
    if (a.text) write(a, w * 0.08, h * 0.58, w * 0.84, h * 0.36);
  },
  film: (a) => {
    const { c, w, h } = a;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#0c0d16");
    g.addColorStop(0.6, a.color);
    g.addColorStop(1, "#0c0d16");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    disc(c, a.ink, w * 0.5, h * 0.36, w * 0.26);
    poly(c, "#0c0d16", [
      [0, h * 0.62],
      [w * 0.14, h * 0.46],
      [w * 0.2, h * 0.5],
      [w * 0.34, h * 0.3],
      [w * 0.42, h * 0.48],
      [w * 0.58, h * 0.4],
      [w * 0.74, h * 0.52],
      [w * 0.86, h * 0.42],
      [w, h * 0.56],
      [w, h * 0.68],
      [0, h * 0.68],
    ]);
    write({ ...a, text: a.text || "THE TOWN" }, w * 0.06, h * 0.69, w * 0.88, h * 0.18);
    c.fillStyle = "rgba(255,255,255,.55)";
    for (let i = 0; i < 3; i++)
      c.fillRect(w * (0.2 + i * 0.05), h * (0.9 + i * 0.022), w * (0.6 - i * 0.1), h * 0.009);
  },
  sunset: (a) => {
    const { c, w, h } = a;
    const g = c.createLinearGradient(0, 0, 0, h * 0.62);
    g.addColorStop(0, "#40316e");
    g.addColorStop(0.55, "#e0637a");
    g.addColorStop(1, "#ffc067");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    disc(c, "#fff0b0", w * 0.5, h * 0.52, Math.min(w, h) * 0.15);
    c.fillStyle = "#274a72";
    c.fillRect(0, h * 0.58, w, h);
    c.fillStyle = "#ffcf86";
    for (let i = 0; i < 6; i++)
      c.fillRect(
        w * (0.36 + (i % 2) * 0.05),
        h * (0.62 + i * 0.055),
        w * (0.26 - i * 0.03),
        h * 0.015,
      );
    caption(a);
  },
  mountain: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#bfe0ea";
    c.fillRect(0, 0, w, h);
    disc(c, "#ffe9a0", w * 0.75, h * 0.2, w * 0.08);
    const peak = (x: number, y: number, s: number, color: string) => {
      poly(c, color, [
        [x - s, h],
        [x, y],
        [x + s, h],
      ]);
      const k = 0.24;
      poly(c, "#ffffff", [
        [x - s * k, y + (h - y) * k],
        [x, y],
        [x + s * k, y + (h - y) * k],
        [x + s * k * 0.4, y + (h - y) * k * 0.75],
        [x, y + (h - y) * k * 1.1],
        [x - s * k * 0.4, y + (h - y) * k * 0.75],
      ]);
    };
    peak(w * 0.7, h * 0.34, w * 0.6, "#7f9bb0");
    peak(w * 0.34, h * 0.24, w * 0.62, "#587a92");
    c.fillStyle = "#3f7a4e";
    c.fillRect(0, h * 0.78, w, h);
    caption(a);
  },
  abstract: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#f1e9d8";
    c.fillRect(0, 0, w, h);
    disc(c, a.color, w * 0.36, h * 0.34, w * 0.25);
    c.globalAlpha = 0.85;
    c.fillStyle = "#e0a92e";
    c.fillRect(w * 0.44, h * 0.3, w * 0.4, h * 0.34);
    poly(c, "#24384f", [
      [w * 0.1, h * 0.78],
      [w * 0.5, h * 0.46],
      [w * 0.66, h * 0.78],
    ]);
    c.globalAlpha = 1;
    c.strokeStyle = "#1d1d1d";
    c.lineWidth = w * 0.014;
    c.beginPath();
    c.moveTo(w * 0.1, h * 0.14);
    c.bezierCurveTo(w * 0.9, h * 0.1, w * 0.2, h * 0.6, w * 0.9, h * 0.72);
    c.stroke();
    caption({ ...a, ink: "#1d1d1d" });
  },
  portrait: (a) => {
    const { c, w, h } = a;
    const s = Math.min(w, h * 0.8);
    c.fillStyle = a.color;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#33405a";
    c.beginPath();
    c.ellipse(w / 2, h, s * 0.42, h * 0.42, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#c98f6a";
    c.fillRect(w / 2 - s * 0.07, h * 0.45, s * 0.14, h * 0.2);
    disc(c, "#3a2418", w / 2, h * 0.34, s * 0.23);
    c.fillStyle = "#e0ac86";
    c.beginPath();
    c.ellipse(w / 2, h * 0.38, s * 0.16, s * 0.2, 0, 0, Math.PI * 2);
    c.fill();
    for (const k of [-1, 1]) disc(c, "#2b2320", w / 2 + k * s * 0.06, h * 0.37, s * 0.017);
    c.fillStyle = "#a8503f";
    c.fillRect(w / 2 - s * 0.045, h * 0.37 + s * 0.1, s * 0.09, s * 0.018);
    caption(a);
  },
  map: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#e9e2cc";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#b9d3a2";
    c.fillRect(w * 0.08, h * 0.1, w * 0.3, h * 0.26);
    c.fillRect(w * 0.62, h * 0.52, w * 0.3, h * 0.2);
    c.strokeStyle = "#7db4cf";
    c.lineWidth = w * 0.08;
    c.beginPath();
    c.moveTo(0, h * 0.5);
    c.bezierCurveTo(w * 0.4, h * 0.3, w * 0.5, h * 0.8, w, h * 0.4);
    c.stroke();
    c.strokeStyle = "#ffffff";
    c.lineWidth = w * 0.025;
    for (const k of [0.2, 0.44, 0.7, 0.9]) {
      c.beginPath();
      c.moveTo(w * k, 0);
      c.lineTo(w * k, h);
      c.moveTo(0, h * k);
      c.lineTo(w, h * k);
      c.stroke();
    }
    disc(c, "#d2472f", w * 0.44, h * 0.44, w * 0.04);
    if (a.text) {
      c.fillStyle = a.color;
      c.fillRect(0, h * 0.84, w, h * 0.16);
      write(a, w * 0.06, h * 0.86, w * 0.88, h * 0.12);
    }
  },
  picture: (a) => {
    const { c, w, h } = a;
    c.fillStyle = "#e6e2d8";
    c.fillRect(0, 0, w, h);
    write({ ...a, text: "No picture yet", ink: "#8a857a" }, w * 0.1, h * 0.3, w * 0.8, h * 0.4);
  },
};

export const posterTexture = (key: string): THREE.Texture => {
  const [design, text, color, ink, ratio, image] = JSON.parse(key.slice(key.indexOf(":") + 1)) as [
    PosterDesign,
    string,
    string,
    string,
    number,
    string,
  ];
  const el = document.createElement("canvas");
  const r = Math.min(8, Math.max(1 / 8, ratio || 1));
  const long = 384;
  el.width = Math.round(r > 1 ? long : long * r);
  el.height = Math.round(r > 1 ? long / r : long);
  const c = el.getContext("2d")!;
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const paint = () => {
    c.reset();
    c.fillStyle = color;
    c.fillRect(0, 0, el.width, el.height);
    (ART[design] ?? ART.text)({ c, w: el.width, h: el.height, text, color, ink });
    t.needsUpdate = true;
  };
  paint();
  if (!document.fonts.check(`20px ${FONT}`))
    void document.fonts.load(`20px ${FONT}`).then(paint, () => {});
  if (image) {
    const img = new Image();
    img.onload = () => {
      // Fills the frame; what doesn't fit is cut off at the sides.
      const k = Math.max(el.width / img.width, el.height / img.height);
      const [w, h] = [img.width * k, img.height * k];
      c.drawImage(img, (el.width - w) / 2, (el.height - h) / 2, w, h);
      t.needsUpdate = true;
    };
    img.src = image;
  }
  return t;
};
