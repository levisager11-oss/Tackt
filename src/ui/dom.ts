// Small helpers for building the screens.

import { shape } from "../render/renderer";
import type { Kind } from "../sim/types";

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export const num = (n: number) => Math.round(n).toLocaleString("en-US");

const svg = (d: string, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const ICON = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  pause: svg('<path d="M8 5v14M16 5v14"/>'),
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>`,
  fast: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v14l9-7zM12 5v14l9-7z"/></svg>`,
  faster: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M1 6v12l7-6zM8.5 6v12l7-6zM16 6v12l7-6z"/></svg>`,
  undo: svg('<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12"/>', 'viewBox="0 0 24 26"'),
  fit: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  coin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.8c0-1 1.1-1.6 2.5-1.6s2.500.6 2.500 1.700-1 1.600-2.500 2-2.600.900-2.600 2.100 1.200 1.800 2.600 1.800 2.600-.7 2.600-1.800" stroke-linecap="round"/></svg>`,
  people: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500z"/><circle cx="17.500" cy="9" r="2.600"/><path d="M17.500 13.300c3 0 5 2 5 5.200h-4.300c-.2-2-.9-3.700-2.200-4.900.5-.2 1-.3 1.500-.3z"/></svg>`,
  sound: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.500 8.500a5 5 0 0 1 0 7"/>'),
  music: svg('<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>'),
  moon: svg('<path d="M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.300a2.600 2.600 0 1 1 3.700 2.400c-.8.400-1.200 1-1.200 1.800"/><path d="M12 17h.01"/>'),
  medal: svg('<circle cx="12" cy="14" r="5.500"/><path d="M8.500 9.500 6 3h4l2 4 2-4h4l-2.500 6.500"/>'),
  share: svg('<path d="M12 15V4M8 7.500 12 4l4 3.500"/><path d="M5 12v7h14v-7"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.600 2.500 3.800 5.500 3.800 9s-1.200 6.500-3.800 9c-2.600-2.500-3.800-5.500-3.800-9S9.400 5.500 12 3z"/>'),
};

/** A small picture of a kind of place. */
export function kindIcon(kind: Kind, size = 18, color = "currentColor"): string {
  const c = document.createElement("canvas");
  void c;
  const p = new PathRecorder();
  shape(p as unknown as Path2D, kind, 8);
  return `<svg class="kind" width="${size}" height="${size}" viewBox="-11 -11 22 22"><path d="${p.d}" fill="none" stroke="${color}" stroke-width="2.600" stroke-linejoin="round"/></svg>`;
}

class PathRecorder {
  d = "";
  moveTo(x: number, y: number) { this.d += `M${x.toFixed(2)} ${y.toFixed(2)}`; }
  lineTo(x: number, y: number) { this.d += `L${x.toFixed(2)} ${y.toFixed(2)}`; }
  closePath() { this.d += "Z"; }
  arc(x: number, y: number, r: number) { this.d = `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`; }
}
