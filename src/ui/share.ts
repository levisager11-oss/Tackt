// The picture of a network, to share or save.

import { Renderer } from "../render/renderer";
import type { Game } from "../sim/game";

export function makePoster(g: Game, dark: boolean): HTMLCanvasElement {
  const W = 1080, H = 1350, top = 170, foot = 150;
  const mapC = document.createElement("canvas");
  const r = new Renderer(mapC);
  r.resize(W, H - top - foot, 1);
  r.inset = { top: 40, bottom: 40, left: 40, right: 40 };
  r.cam = r.fit(g);
  r.draw(g, { dark, time: 0, selLine: -1, selSeg: -1, selStation: -1, selTrain: -1, preview: null, rings: [], focus: false, poster: true });
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  const ink = dark ? "#f2f4f7" : "#16181d", paper = dark ? "#10161d" : "#ffffff";
  x.fillStyle = paper; x.fillRect(0, 0, W, H);
  x.drawImage(mapC, 0, top);
  x.fillStyle = ink;
  x.font = '900 64px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
  x.textBaseline = "alphabetic";
  let px = 60;
  for (const ch of "TACKT") { x.fillText(ch, px, 108); px += x.measureText(ch).width + 12; }
  for (const [i, col] of ["#e4002b", "#f59e0b", "#0072ce"].entries()) { x.fillStyle = col; x.beginPath(); x.arc(px + 22 + i * 34, 86, 12, 0, 7); x.fill(); }
  x.fillStyle = ink; x.textAlign = "right";
  x.font = '800 44px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
  x.fillText(g.c.name, W - 60, 92);
  x.font = '600 24px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
  x.globalAlpha = 0.6; x.fillText(`Day ${g.s.day + 1}`, W - 60, 128); x.globalAlpha = 1;
  x.fillRect(60, top - 14, W - 120, 4);
  x.fillRect(60, H - foot + 10, W - 120, 4);
  const st = g.s.stats;
  const cells: [string, string][] = [[st.delivered.toLocaleString("en-US"), "travellers"], [Math.round(g.punctuality() * 100) + "%", "on time"], [String(g.s.trains.length), "trains"], [String(g.s.lines.filter((l) => l.stops.length > 1).length), "lines"]];
  cells.forEach(([big, small], i) => {
    const cx = 60 + ((W - 120) / cells.length) * (i + 0.5);
    x.textAlign = "center"; x.fillStyle = ink;
    x.font = '800 50px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif'; x.fillText(big, cx, H - foot + 78);
    x.font = '600 22px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif'; x.globalAlpha = 0.6; x.fillText(small, cx, H - foot + 112); x.globalAlpha = 1;
  });
  return c;
}

/** A small picture of the network for Toki's list of creations (JPEG, 480x360). */
export function makeThumb(g: Game, dark: boolean): string {
  const c = document.createElement("canvas");
  const r = new Renderer(c);
  r.resize(480, 360, 1);
  r.inset = { top: 18, bottom: 18, left: 18, right: 18 };
  // Frame the network itself: the stations its lines call at.
  const on = new Set(g.s.lines.flatMap((l) => l.stops));
  let a = Infinity, b = Infinity, cc = -Infinity, d = -Infinity;
  for (const st of g.s.stations) if (on.has(st.id)) { a = Math.min(a, st.x); b = Math.min(b, st.y); cc = Math.max(cc, st.x); d = Math.max(d, st.y); }
  if (on.size) { const pad = 46, z = Math.min(444 / (cc - a + pad * 2), 324 / (d - b + pad * 2), 2.2); r.cam = { z, x: (a + cc) / 2, y: (b + d) / 2 }; }
  else r.cam = r.fit(g);
  r.draw(g, { dark, time: 0, selLine: -1, selSeg: -1, selStation: -1, selTrain: -1, preview: null, rings: [], focus: false, poster: true });
  return c.toDataURL("image/jpeg", 0.82);
}

export async function sharePoster(canvas: HTMLCanvasElement, text: string): Promise<"shared" | "saved" | "none"> {
  const blob: Blob | null = await new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));
  if (!blob) return "none";
  const file = new File([blob], "tackt-network.png", { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return "shared"; }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return "shared";
  }
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "tackt-network.png";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return "saved";
  } catch { return "none"; }
}
