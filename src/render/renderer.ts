// Draws a round on the canvas, in the style of a network map.

import type { Crossing, Game } from "../sim/game";
import { groundAt, pointAt, type Path } from "../sim/geom";
import { LINE_COLORS, TRAINS, WAGON_LEN } from "../sim/rules";
import type { Kind, MapData, Season, Station, Train } from "../sim/types";

export interface Theme {
  sea: string; land: string; country: string; border: string; lake: string; mountain: string; peak: string;
  ink: string; paper: string; soft: string; warn: string; bad: string; ghost: string;
  /** What lies around the map sheet. */
  table: string; edge: string;
}
const LIGHT: Theme = {
  sea: "#e3ecf3", land: "#efede7", country: "#ffffff", border: "#c4beb1", lake: "#cfe0ee", mountain: "#ece7dc", peak: "#cdc5b3",
  ink: "#16181d", paper: "#ffffff", soft: "#8a8f98", warn: "#f59e0b", bad: "#e4002b", ghost: "#b6bac2",
  table: "#d9d5cb", edge: "#16181d",
};
const DARK: Theme = {
  sea: "#0d141b", land: "#151d26", country: "#1e2832", border: "#3a4856", lake: "#101a24", mountain: "#27323d", peak: "#3b4957",
  ink: "#f2f4f7", paper: "#10161d", soft: "#7d8794", warn: "#fbbf24", bad: "#ff4d6a", ghost: "#4b5663",
  table: "#05080b", edge: "#5a6878",
};
/** What each season adds to the colour of the land: [colour, how much] in the light look, and the land's colour in the dark look. */
const TINT: Record<Season, [string, number, string]> = {
  spring: ["#f4fbef", 0.25, "#1e2a30"], summer: ["#fff7d6", 0.3, "#232a2c"], autumn: ["#f7e6cf", 0.3, "#262829"], winter: ["#eaf2fa", 0.6, "#1c2733"],
};
function mix(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, "0")).join("");
}

export interface Camera { x: number; y: number; z: number }
export interface Preview {
  line: number;
  /** The stops the line would have. */
  stops: number[];
  ok: boolean;
  note: string;
  /** Where the finger is (map units), when it is not on a station. */
  loose?: { x: number; y: number; from: number };
}
export interface Look {
  dark: boolean;
  time: number;
  selLine: number;
  selSeg: number;
  selStation: number;
  selTrain: number;
  preview: Preview | null;
  /** Stations to ring (the tutorial points at them). */
  rings: number[];
  /** Hide lines that are not the selected one a little. */
  focus: boolean;
  poster?: boolean;
}

function pathOf(polys: number[][][]): Path2D {
  const p = new Path2D();
  for (const poly of polys)
    for (const r of poly) {
      for (let i = 0; i < r.length; i += 2) i ? p.lineTo(r[i], r[i + 1]) : p.moveTo(r[i], r[i + 1]);
      p.closePath();
    }
  return p;
}

interface MapPaths { land: Path2D; country: Path2D; lakes: Path2D; mountains: Path2D; volcanoes: Path2D | null }
const cache = new Map<string, MapPaths>();
function mapPaths(m: MapData): MapPaths {
  let c = cache.get(m.id);
  if (!c) { c = { land: pathOf(m.land), country: pathOf(m.country), lakes: pathOf(m.lakes), mountains: pathOf(m.mountains), volcanoes: m.volcanoes ? pathOf(m.volcanoes) : null }; cache.set(m.id, c); }
  return c;
}

/** The outline of a kind of place, centred on 0,0 with "radius" r. */
export function shape(ctx: CanvasRenderingContext2D | Path2D, kind: Kind, r: number) {
  const poly = (pts: number[]) => { for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i] * r, pts[i + 1] * r) : ctx.moveTo(pts[i] * r, pts[i + 1] * r); ctx.closePath(); };
  switch (kind) {
    case "town": ctx.moveTo(r, 0); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.closePath(); break;
    case "city": poly([-0.86, -0.86, 0.86, -0.86, 0.86, 0.86, -0.86, 0.86]); break;
    case "village": poly([0, -1.05, 1, 0.78, -1, 0.78]); break;
    case "resort": poly([0, -1.15, 1.05, 0, 0, 1.15, -1.05, 0]); break;
    case "peak": poly([-1.15, 0.8, -0.35, -0.75, 0.05, -0.1, 0.45, -1.0, 1.15, 0.8]); break;
    case "cargo": poly([1.05, 0, 0.52, 0.92, -0.52, 0.92, -1.05, 0, -0.52, -0.92, 0.52, -0.92]); break;
    case "capital": {
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 0.52 : 1.22; pts.push(Math.cos(a) * rr, Math.sin(a) * rr); }
      poly(pts); break;
    }
  }
}

export class Renderer {
  cam: Camera = { x: 500, y: 500, z: 0.5 };
  w = 300; h = 300; dpr = 1;
  /** Space taken by the bars at the edges, in pixels. */
  inset = { top: 60, bottom: 76, left: 8, right: 8 };
  theme: Theme = LIGHT;
  private labelSide = new Map<number, number>();
  private crowdSide = new Map<number, number>();
  private labelFor = "";
  private lake = "#cfe0ee";

  constructor(public canvas: HTMLCanvasElement, public ctx: CanvasRenderingContext2D = canvas.getContext("2d")!) {}

  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.dpr = dpr;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
  }

  sx(x: number) { return (x - this.cam.x) * this.cam.z + this.w / 2; }
  sy(y: number) { return (y - this.cam.y) * this.cam.z + this.h / 2; }
  wx(px: number) { return (px - this.w / 2) / this.cam.z + this.cam.x; }
  wy(py: number) { return (py - this.h / 2) / this.cam.z + this.cam.y; }

  /** The camera that shows all open stations (or the whole country). */
  fit(g: Game, whole = false): Camera {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    const iw = Math.max(80, this.w - this.inset.left - this.inset.right), ih = Math.max(80, this.h - this.inset.top - this.inset.bottom);
    let z: number;
    if (whole) { a = 0; b = 0; c = g.map.w; d = g.map.h; z = Math.min(iw / (c - a), ih / (d - b), 3.2); }
    else {
      for (const st of g.s.stations) if (st.open) { a = Math.min(a, st.x); b = Math.min(b, st.y); c = Math.max(c, st.x); d = Math.max(d, st.y); }
      // Room around the outermost stations for their names and their waiting travellers: that is a size on the screen, not on the map.
      const mx = Math.min(74, iw * 0.2), my = Math.min(46, ih * 0.16);
      z = Math.min((iw - mx * 2) / Math.max(1, c - a), (ih - my * 2) / Math.max(1, d - b), 3.2);
    }
    return {
      z,
      x: (a + c) / 2 - (this.inset.left - this.inset.right) / 2 / z,
      y: (b + d) / 2 - (this.inset.top - this.inset.bottom) / 2 / z,
    };
  }

  clampCam(g: Game) {
    const c = this.cam;
    const min = Math.min(this.w / (g.map.w * 1.5), this.h / (g.map.h * 1.5));
    c.z = Math.max(min, Math.min(6, c.z));
    c.x = Math.max(-100, Math.min(g.map.w + 100, c.x));
    c.y = Math.max(-100, Math.min(g.map.h + 100, c.y));
  }

  get lineW() { return Math.max(3, Math.min(7, this.cam.z * 4.4)); }
  stationR(st: { hub: boolean; built: boolean }) { return Math.max(7, Math.min(15, this.cam.z * 10)) * (st.hub || st.built ? 1.28 : 1); }

  /** How far to the side each line runs on a shared track, in map units. */
  private offsets(g: Game): Map<string, number> {
    const out = new Map<string, number>();
    const by = new Map<number, number[]>();
    for (const line of g.s.lines) for (const seg of g.lineSegs.get(line.id) ?? []) {
      if (!seg) continue;
      const l = by.get(seg.id); if (l) { if (!l.includes(line.id)) l.push(line.id); } else by.set(seg.id, [line.id]);
    }
    const step = (this.lineW + 1.5) / this.cam.z;
    for (const [seg, lines] of by) lines.sort((a, b) => a - b).forEach((id, i) => out.set(seg + ":" + id, (i - (lines.length - 1) / 2) * step));
    return out;
  }

  /** A little ferry boat lying at a crossing. */
  private boat(p: { x: number; y: number; a: number }, col: string, lw: number, dark: boolean) {
    const ctx = this.ctx, l = lw * 3.2, w = lw * 1.5;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
    ctx.beginPath(); ctx.moveTo(-l, -w); ctx.lineTo(l * 0.7, -w); ctx.quadraticCurveTo(l * 1.15, 0, l * 0.7, w); ctx.lineTo(-l, w); ctx.closePath();
    ctx.fillStyle = dark ? "#d6dde6" : "#1f2a37"; ctx.fill();
    ctx.fillStyle = col; ctx.fillRect(-l * 0.55, -w * 0.5, l * 0.9, w);
    ctx.restore();
  }

  private trace(path: Path, off: number, from = 0, to = path.len) {
    const ctx = this.ctx, { pts, at } = path;
    const n = at.length;
    const put = (x: number, y: number, a: number, first: boolean) => {
      const px = x - Math.sin(a) * off, py = y + Math.cos(a) * off;
      first ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    };
    const s = pointAt(path, from);
    put(s.x, s.y, s.a, true);
    for (let i = 1; i < n - 1; i++) {
      if (at[i] <= from || at[i] >= to) continue;
      const a = Math.atan2(pts[i * 2 + 3] - pts[i * 2 - 1], pts[i * 2 + 2] - pts[i * 2 - 2]);
      put(pts[i * 2], pts[i * 2 + 1], a, false);
    }
    const e = pointAt(path, to);
    put(e.x, e.y, e.a, false);
  }

  draw(g: Game, look: Look) {
    const ctx = this.ctx, s = g.s, z = this.cam.z, dpr = this.dpr;
    const T = (this.theme = look.dark ? DARK : LIGHT);
    const mp = mapPaths(g.map);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = T.table;
    ctx.fillRect(0, 0, this.w, this.h);
    const world = () => ctx.setTransform(z * dpr, 0, 0, z * dpr, (this.w / 2 - this.cam.x * z) * dpr, (this.h / 2 - this.cam.y * z) * dpr);
    const screen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The map is a sheet of paper lying on a table.
    world();
    ctx.fillStyle = look.dark ? "rgba(0,0,0,.5)" : "rgba(0,0,0,.14)";
    ctx.fillRect(5 / z, 6 / z, g.map.w, g.map.h);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, g.map.w, g.map.h); ctx.clip();
    const tint = TINT[g.season];
    const sea = look.dark ? T.sea : g.c.sea, lake = look.dark ? T.lake : mix(g.c.sea, "#9fc3e0", 0.35);
    ctx.fillStyle = sea; ctx.fillRect(0, 0, g.map.w, g.map.h);
    ctx.fillStyle = T.land; ctx.fill(mp.land, "evenodd");
    ctx.fillStyle = look.dark ? tint[2] : mix(g.c.paper, tint[0], tint[1]); ctx.fill(mp.country, "evenodd");
    ctx.fillStyle = g.season === "winter" ? (look.dark ? "#33414f" : "#e9edf1") : T.mountain; ctx.fill(mp.mountains, "evenodd");
    if (z > 0.45) {
      ctx.strokeStyle = g.season === "winter" ? (look.dark ? "#6f8296" : "#b9c4cf") : T.peak;
      ctx.lineWidth = 1.2 / Math.max(z, 0.6); ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath();
      const pk = g.map.peaks;
      for (let i = 0; i < pk.length; i += 2) { ctx.moveTo(pk[i] - 4, pk[i + 1] + 3); ctx.lineTo(pk[i], pk[i + 1] - 3.5); ctx.lineTo(pk[i] + 4, pk[i + 1] + 3); }
      ctx.stroke();
    }
    // Volcanoes: warm slopes, and a cone with a glowing crater on each.
    if (mp.volcanoes) {
      ctx.fillStyle = look.dark ? "#3a2c28" : "#f2e1d0"; ctx.fill(mp.volcanoes, "evenodd");
      const v = g.map.vents ?? [];
      if (z > 0.3) for (let i = 0; i < v.length; i += 2) {
        const x = v[i], y = v[i + 1];
        ctx.beginPath(); ctx.moveTo(x - 9, y + 5); ctx.lineTo(x - 2.6, y - 5); ctx.lineTo(x + 2.6, y - 5); ctx.lineTo(x + 9, y + 5); ctx.closePath();
        ctx.fillStyle = look.dark ? "#5b4239" : "#d9b79b"; ctx.fill();
        ctx.strokeStyle = look.dark ? "#7a5a4c" : "#b98f70"; ctx.lineWidth = 1.1 / Math.max(z, 0.6); ctx.lineJoin = "round"; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 2.4, y - 5); ctx.lineTo(x + 2.4, y - 5);
        ctx.strokeStyle = "#e4572e"; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.stroke();
        ctx.beginPath(); ctx.arc(x + 1.5, y - 9.5, 2.2, 0, Math.PI * 2); ctx.arc(x + 4.2, y - 12.5, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = look.dark ? "rgba(200,200,210,.25)" : "rgba(120,110,100,.22)"; ctx.fill();
      }
    }
    ctx.fillStyle = lake; ctx.fill(mp.lakes, "evenodd");
    this.lake = lake;
    ctx.strokeStyle = T.border; ctx.lineWidth = 1.3 / z; ctx.lineJoin = "round"; ctx.stroke(mp.country);
    // Night falls gently on the sheet.
    const h = g.hour, night = h < 5 ? 1 : h < 6.5 ? (6.5 - h) / 1.5 : h > 21 ? Math.min(1, (h - 21) / 1.5) : 0;
    if (night > 0 && !look.poster) { ctx.fillStyle = look.dark ? `rgba(0,0,0,${0.22 * night})` : `rgba(30,45,80,${0.13 * night})`; ctx.fillRect(0, 0, g.map.w, g.map.h); }
    ctx.restore();
    ctx.strokeStyle = T.edge; ctx.lineWidth = 2 / z; ctx.strokeRect(0, 0, g.map.w, g.map.h);

    const off = this.offsets(g);
    const lw = this.lineW / z;
    world();
    ctx.lineCap = "round"; ctx.lineJoin = "round";

    // Track that no line uses (it stays because something was built on it).
    for (const seg of s.segments) {
      if (g.segUsed(seg)) continue;
      const path = g.paths.get(seg.id)!;
      ctx.strokeStyle = T.ghost; ctx.lineWidth = lw * 0.7; ctx.setLineDash([lw * 1.6, lw * 1.6]);
      ctx.beginPath(); this.trace(path, 0); ctx.stroke(); ctx.setLineDash([]);
    }

    // The selected track glows.
    if (look.selSeg >= 0 && g.paths.has(look.selSeg)) {
      const path = g.paths.get(look.selSeg)!;
      ctx.strokeStyle = look.dark ? "rgba(255,255,255,.28)" : "rgba(0,0,0,.16)"; ctx.lineWidth = lw * 4.2;
      ctx.beginPath(); this.trace(path, 0); ctx.stroke();
    }

    // Lines.
    for (const line of s.lines) {
      const segs = g.lineSegs.get(line.id) ?? [];
      const dim = look.focus && look.selLine >= 0 && look.selLine !== line.id;
      const col = LINE_COLORS[line.color];
      ctx.globalAlpha = dim ? 0.3 : 1;
      for (const seg of segs) {
        if (!seg) continue;
        const path = g.paths.get(seg.id)!;
        const o = off.get(seg.id + ":" + line.id) ?? 0;
        const steep = g.isSteep(seg);
        // Bridges get rails either side; a ferry is a dashed crossing with its boat.
        const ferry = !!seg.ferry && path.water > 0;
        for (const [a, b, kind] of path.runs) {
          if (kind !== 1 || ferry) continue;
          ctx.strokeStyle = T.ink; ctx.lineWidth = lw * (seg.double ? 2.1 : 1.75); ctx.lineCap = "butt";
          ctx.beginPath(); this.trace(path, o, a, b); ctx.stroke();
          ctx.strokeStyle = this.lake; ctx.lineWidth = lw * (seg.double ? 1.7 : 1.3);
          ctx.beginPath(); this.trace(path, o, a - 0.5, b + 0.5); ctx.stroke(); ctx.lineCap = "round";
        }
        ctx.strokeStyle = col; ctx.lineWidth = lw * (seg.double ? 1.45 : 1);
        if (!ferry) { ctx.beginPath(); this.trace(path, o); ctx.stroke(); }
        else {
          let from = 0;
          const water = path.runs.filter((r) => r[2] === 1);
          ctx.beginPath();
          for (const [a, b] of water) { this.trace(path, o, from, a); from = b; }
          this.trace(path, o, from, path.len); ctx.stroke();
          ctx.setLineDash([lw * 1.1, lw * 1.1]); ctx.lineWidth = lw * 0.75; ctx.beginPath();
          for (const [a, b] of water) this.trace(path, o, a, b);
          ctx.stroke(); ctx.setLineDash([]);
          for (const [a, b] of water) this.boat(pointAt(path, (a + b) / 2), col, lw, look.dark);
        }
        if (seg.double) { ctx.strokeStyle = look.dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.85)"; ctx.lineWidth = lw * 0.3; ctx.beginPath(); this.trace(path, o, 6, path.len - 6); ctx.stroke(); }
        // Mountains: a tunnel is dotted, steep track has sleepers.
        for (const [a, b, kind] of path.runs) {
          if (kind !== 2) continue;
          if (seg.tunnel) {
            ctx.strokeStyle = look.dark ? "rgba(16,22,29,.75)" : "rgba(255,255,255,.75)"; ctx.lineWidth = lw * (seg.double ? 1.5 : 1.05); ctx.lineCap = "butt";
            ctx.setLineDash([lw * 0.9, lw * 0.9]); ctx.beginPath(); this.trace(path, o, a, b); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "round";
          } else if (steep) {
            ctx.strokeStyle = T.ink; ctx.lineWidth = lw * 1.9; ctx.lineCap = "butt";
            ctx.setLineDash([lw * 0.28, lw * 1.1]); ctx.beginPath(); this.trace(path, o, a, b); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "round";
          }
        }
      }
      // The grips at the ends.
      if (line.stops.length > 1 && !g.isLoop(line) && !look.poster) {
        for (const end of [0, 1]) {
          const seg = segs[end ? segs.length - 1 : 0];
          if (!seg) continue;
          const tip = this.gripAt(g, line.id, end as 0 | 1);
          if (!tip) continue;
          ctx.strokeStyle = col; ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(tip.sx, tip.sy); ctx.lineTo(tip.x, tip.y); ctx.stroke();
          ctx.lineWidth = lw * 1.05;
          const nx = -Math.sin(tip.a), ny = Math.cos(tip.a), half = (this.lineW * 1.5) / z;
          ctx.beginPath(); ctx.moveTo(tip.x - nx * half, tip.y - ny * half); ctx.lineTo(tip.x + nx * half, tip.y + ny * half); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    // The line being drawn.
    if (look.preview) this.drawPreview(g, look.preview, lw);

    // Crossings.
    if (!look.poster) for (const cr of g.crossings) this.drawCrossing(g, cr, look);

    // Trains.
    for (const t of s.trains) this.drawTrain(g, t, off, look);

    // Stations.
    screen();
    this.sides(g);
    for (const st of s.stations) if (st.open) this.drawStation(g, st, look);
    for (const id of look.rings) {
      const st = s.stations[id]; if (!st) continue;
      const r = this.stationR(st) + 9 + Math.sin(look.time * 4) * 3;
      ctx.strokeStyle = T.bad; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(this.sx(st.x), this.sy(st.y), r, 0, Math.PI * 2); ctx.stroke();
    }
  }

  /** The end of a line's grip (map units): where it sticks out of its last station. */
  gripAt(g: Game, lineId: number, end: 0 | 1): { x: number; y: number; sx: number; sy: number; a: number } | null {
    const line = g.s.lines[lineId];
    if (!line || line.stops.length < 2 || g.isLoop(line)) return null;
    const segs = g.lineSegs.get(lineId) ?? [];
    const seg = segs[end ? segs.length - 1 : 0];
    if (!seg) return null;
    const path = g.paths.get(seg.id)!;
    const stId = line.stops[end ? line.stops.length - 1 : 0];
    const st = g.s.stations[stId];
    const atA = seg.a === stId;
    const p = pointAt(path, atA ? 0.01 : path.len - 0.01);
    const a = atA ? p.a + Math.PI : p.a; // pointing away from the line
    const len = (this.stationR(st) + (st.hub || st.built ? 20 : 15)) / this.cam.z;
    return { sx: st.x, sy: st.y, x: st.x + Math.cos(a) * len, y: st.y + Math.sin(a) * len, a };
  }

  private drawPreview(g: Game, pv: Preview, lw: number) {
    const ctx = this.ctx, s = g.s;
    const col = pv.ok ? LINE_COLORS[s.lines[pv.line]?.color ?? 0] : this.theme.bad;
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = 0.75;
    ctx.setLineDash([lw * 1.4, lw * 1.2]);
    const have = new Set<string>();
    const line = s.lines[pv.line];
    if (line) for (let i = 0; i + 1 < line.stops.length; i++) have.add(Math.min(line.stops[i], line.stops[i + 1]) + "-" + Math.max(line.stops[i], line.stops[i + 1]));
    for (let i = 0; i + 1 < pv.stops.length; i++) {
      const a = s.stations[pv.stops[i]], b = s.stations[pv.stops[i + 1]];
      const k = Math.min(a.id, b.id) + "-" + Math.max(a.id, b.id);
      if (have.has(k)) continue;
      const seg = g.segByKey.get(k);
      ctx.beginPath();
      if (seg) this.trace(g.paths.get(seg.id)!, 0);
      else { ctx.moveTo(a.x, a.y); const dx = b.x - a.x, dy = b.y - a.y; const d = Math.min(Math.abs(dx), Math.abs(dy)); if (Math.abs(dx) > Math.abs(dy)) ctx.lineTo(b.x - Math.sign(dx) * d, a.y); else ctx.lineTo(a.x, b.y - Math.sign(dy) * d); ctx.lineTo(b.x, b.y); }
      ctx.stroke();
    }
    if (pv.loose) { const a = s.stations[pv.loose.from]; if (a) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pv.loose.x, pv.loose.y); ctx.stroke(); } }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  private drawCrossing(g: Game, cr: Crossing, look: Look) {
    const ctx = this.ctx, z = this.cam.z, T = this.theme;
    const fly = g.s.flyovers[cr.key] != null;
    const r = Math.max(3.2, Math.min(6, z * 4.2)) / z;
    if (fly) {
      ctx.strokeStyle = T.ink; ctx.lineWidth = r * 0.42;
      ctx.beginPath(); ctx.arc(cr.x, cr.y, r * 1.5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(cr.x, cr.y, r * 1.5, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      return;
    }
    const busy = g.s.locks[cr.key] != null;
    ctx.fillStyle = busy ? T.warn : T.paper; ctx.strokeStyle = T.ink; ctx.lineWidth = r * 0.42;
    ctx.beginPath(); ctx.moveTo(cr.x, cr.y - r * 1.25); ctx.lineTo(cr.x + r * 1.25, cr.y); ctx.lineTo(cr.x, cr.y + r * 1.25); ctx.lineTo(cr.x - r * 1.25, cr.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    void look;
  }

  private drawTrain(g: Game, t: Train, off: Map<string, number>, look: Look) {
    if (t.line < 0) return;
    const ctx = this.ctx, z = this.cam.z, T = this.theme;
    const line = g.s.lines[t.line]; if (!line) return;
    const spec = TRAINS[t.type];
    // Trains are drawn a little larger than life when zoomed out, so they stay readable.
    const k = Math.max(1, 0.62 / z);
    const wide = (this.lineW * 2.5) / z;
    const col = LINE_COLORS[line.color];
    const cars = 1 + t.wagons;
    const dim = look.focus && look.selLine >= 0 && look.selLine !== line.id;
    ctx.globalAlpha = dim ? 0.35 : 1;
    let back = 0;
    for (let c = 0; c < cars; c++) {
      const len = (c === 0 ? spec.len : WAGON_LEN) * k;
      const p = g.trainAt(t, back + len / 2);
      back += len + 1.2 * k;
      if (!p) continue;
      const o = (off.get(p.seg + ":" + line.id) ?? 0) * p.f;
      const x = p.x - Math.sin(p.a) * o, y = p.y + Math.cos(p.a) * o;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(p.a);
      const hl = len / 2, hw = wide / 2;
      if (g.segById.get(p.seg)?.ferry && groundAt(g.g, p.x, p.y) === 1) {
        // Aboard a ferry: the hull shows under the car.
        ctx.beginPath(); ctx.roundRect(-hl - 2.2 * k, -hw * 1.75, len + 4.4 * k, hw * 3.5, hw * 0.9);
        ctx.fillStyle = look.dark ? "#d6dde6" : "#1f2a37"; ctx.fill();
      }
      const nose = c === 0 ? (t.type === "hsr" ? 0.75 : t.type === "express" ? 0.45 : g.c.nose === 1 ? 0.35 : g.c.nose === 2 ? 0.08 : 0.25) : 0.12;
      const rr = Math.min(hw, hl) * 0.55;
      ctx.beginPath();
      ctx.moveTo(-hl + rr, -hw);
      ctx.lineTo(hl - hw * nose * 2, -hw);
      ctx.quadraticCurveTo(hl, -hw, hl, 0);
      ctx.quadraticCurveTo(hl, hw, hl - hw * nose * 2, hw);
      ctx.lineTo(-hl + rr, hw);
      ctx.quadraticCurveTo(-hl, hw, -hl, hw - rr);
      ctx.lineTo(-hl, -hw + rr);
      ctx.quadraticCurveTo(-hl, -hw, -hl + rr, -hw);
      ctx.closePath();
      const freightBody = t.type === "freight" && c > 0;
      ctx.strokeStyle = T.paper; ctx.lineWidth = 4.2 / z; ctx.stroke();
      ctx.fillStyle = freightBody ? (look.dark ? "#9aa3ad" : "#4b5563") : col;
      ctx.fill();
      ctx.strokeStyle = t.id === look.selTrain ? T.warn : T.ink; ctx.lineWidth = (t.id === look.selTrain ? 2.6 : 1.5) / z; ctx.stroke();
      // What kind of train it is.
      ctx.fillStyle = g.c.band === "dark" ? "rgba(10,14,20,.78)" : "rgba(255,255,255,.92)";
      if (!freightBody && t.type !== "freight" && t.type !== "railcar" && (c > 0 || t.type === "regio")) ctx.fillRect(-hl * 0.72, -hw * 0.62, hl * 1.44, hw * 0.3);
      if (c === 0) {
        if (t.type === "express" || t.type === "hsr") ctx.fillRect(-hl * 0.7, -hw * 0.22, hl * (t.type === "hsr" ? 1.25 : 1.1), hw * 0.44);
        if (t.type === "hsr") ctx.fillRect(-hl * 0.7, -hw * 0.75, hl * 0.3, hw * 1.5);
        if (t.type === "railcar") { ctx.beginPath(); ctx.arc(0, 0, hw * 0.4, 0, Math.PI * 2); ctx.fill(); }
        if (t.type === "freight") ctx.fillRect(-hl * 0.5, -hw * 0.5, hl * 0.5, hw);
      }
      // How full it is: a bar along the car.
      const cap = g.capacity(t), load = t.type === "freight" ? t.crates : t.pax.length;
      const per = cap / cars, inCar = Math.max(0, Math.min(1, (load - c * per) / per));
      if (inCar > 0 && z * k > 0.5 && (c > 0 || t.type === "regio" || cars === 1)) {
        ctx.fillStyle = freightBody ? col : "rgba(0,0,0,.42)";
        const m = hw * 0.34;
        ctx.fillRect(-hl + m, hw - m * 1.55, (len - m * 2) * inCar, m * 0.95);
      }
      ctx.restore();
    }
    // Stuck behind something: a small sign.
    if ((t.state === "wait" && g.s.t - t.waitSince > 3) || t.stuck > 2) {
      const p = g.trainAt(t, 0);
      if (p) { ctx.fillStyle = T.warn; ctx.strokeStyle = T.ink; ctx.lineWidth = 1 / z; const r = 4.2 / z; ctx.beginPath(); ctx.arc(p.x, p.y - wide * 0.95, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  /** On which side of each station its name goes (0 right, 1 left, 2 below, 3 above): away from the neighbours. */
  private sides(g: Game) {
    const open = g.s.stations.filter((x) => x.open);
    const sig = g.map.id + ":" + open.length + ":" + g.s.segments.length + ":" + g.s.lines.map((l) => l.stops[0] + "." + l.stops[l.stops.length - 1]).join();
    if (sig === this.labelFor) return;
    this.labelFor = sig; this.labelSide.clear(); this.crowdSide.clear();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const st of open) {
      let best = 0, bestScore = -Infinity;
      const scores: number[] = [];
      dirs.forEach(([dx, dy], i) => {
        let score = i === 0 ? 0.3 : i === 1 ? 0.1 : 0;
        for (const o of open) {
          if (o === st) continue;
          const vx = o.x - st.x, vy = o.y - st.y, d = Math.hypot(vx, vy);
          if (d > 150) continue;
          score -= Math.max(0, (vx * dx + vy * dy) / d) * (150 - d) / 60;
        }
        for (const seg of g.s.segments) {
          if (seg.a !== st.id && seg.b !== st.id) continue;
          const path = g.paths.get(seg.id)!;
          const p = pointAt(path, seg.a === st.id ? Math.min(24, path.len) : Math.max(0, path.len - 24));
          const vx = p.x - st.x, vy = p.y - st.y, d = Math.hypot(vx, vy) || 1;
          score -= Math.max(0, (vx * dx + vy * dy) / d) * 1.6;
        }
        for (const line of g.s.lines) for (const end of [0, 1] as const) {
          if (line.stops.length < 2 || line.stops[end ? line.stops.length - 1 : 0] !== st.id) continue;
          const tip = this.gripAt(g, line.id, end);
          if (tip) score -= Math.max(0, Math.cos(tip.a) * dx + Math.sin(tip.a) * dy) * 3;
        }
        scores.push(score);
        if (score > bestScore) { bestScore = score; best = i; }
      });
      this.labelSide.set(st.id, best);
      // Waiting travellers stand on the next-best side.
      let crowd = (best + 1) % 4, cs = -Infinity;
      scores.forEach((sc, i) => { if (i !== best && sc > cs) { cs = sc; crowd = i; } });
      this.crowdSide.set(st.id, crowd);
    }
  }

  private drawStation(g: Game, st: Station, look: Look) {
    const ctx = this.ctx, T = this.theme, z = this.cam.z;
    const x = this.sx(st.x), y = this.sy(st.y);
    if (x < -80 || y < -80 || x > this.w + 80 || y > this.h + 80) return;
    const r = this.stationR(st), hub = g.isHub(st);
    const fresh = Math.max(0, 1 - (g.s.t - st.openedAt) / 2.5);

    // How impatient the most impatient traveller is.
    let worst = 0, late = 0;
    for (const p of st.waiting) { const q = p.wait / p.patience; if (q > worst) worst = q; if (p.late) late++; }
    if (worst > 0.45 && !look.poster) {
      ctx.strokeStyle = worst >= 1 ? T.bad : T.warn; ctx.lineWidth = 3;
      const pulse = worst >= 1 ? 2 + Math.sin(look.time * 7) * 1.5 : 0;
      ctx.beginPath(); ctx.arc(x, y, r + 6 + pulse, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, worst)); ctx.stroke();
    }
    if (fresh > 0) { ctx.strokeStyle = T.ink; ctx.globalAlpha = fresh; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 26 * (1 - fresh) + 4, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }

    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = "round";
    if (hub) { ctx.beginPath(); shape(ctx, st.kind, r + 4.5); ctx.fillStyle = T.paper; ctx.fill(); ctx.strokeStyle = T.ink; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.beginPath(); shape(ctx, st.kind, r);
    ctx.fillStyle = st.kind === "cargo" ? (look.dark ? "#3a4654" : "#e5e7eb") : T.paper; ctx.fill();
    ctx.strokeStyle = st.id === look.selStation ? T.bad : T.ink; ctx.lineWidth = Math.max(2.2, r * 0.3); ctx.stroke();
    ctx.restore();

    const side = this.labelSide.get(st.id) ?? 0;
    // Waiting travellers, in rows, on the free side.
    if (!look.poster && (st.waiting.length || st.crates)) {
      const gs = Math.max(3.2, Math.min(5.6, z * 5));
      const perRow = 6, max = 18;
      const cside = this.crowdSide.get(st.id) ?? 1;
      const list = st.waiting.length > max ? st.waiting.slice().sort((a, b) => b.wait / b.patience - a.wait / a.patience).slice(0, max - 1) : st.waiting;
      const count = st.kind === "cargo" ? st.crates : Math.min(st.waiting.length, max);
      const cols = Math.min(perRow, count), rows = Math.ceil(count / perRow);
      const dxs = gs * 2.5, dys = gs * 2.6, pad = r + (hub ? 11 : 7) + gs;
      // Where the first one stands, and which way the row grows.
      let bx = x, by = y, grow = 1;
      if (cside === 0) { bx = x + pad; by = y - ((rows - 1) * dys) / 2; }
      else if (cside === 1) { bx = x - pad; by = y - ((rows - 1) * dys) / 2; grow = -1; }
      else if (cside === 2) { bx = x - ((cols - 1) * dxs) / 2; by = y + pad; }
      else { bx = x - ((cols - 1) * dxs) / 2; by = y - pad - (rows - 1) * dys; }
      const at = (i: number) => [bx + grow * (i % perRow) * dxs, by + Math.floor(i / perRow) * dys];
      if (st.kind === "cargo") {
        ctx.fillStyle = look.dark ? "#9aa3ad" : "#4b5563";
        for (let i = 0; i < st.crates; i++) { const [cx, cy] = at(i); ctx.fillRect(cx - gs * 0.85, cy - gs * 0.85, gs * 1.7, gs * 1.7); }
      } else {
        list.forEach((p, i) => {
          const [cx, cy] = at(i);
          const q = p.wait / p.patience;
          ctx.save(); ctx.translate(cx, cy); ctx.beginPath(); shape(ctx, p.dest, gs);
          ctx.fillStyle = p.late ? T.bad : q > 0.66 ? T.warn : T.ink; ctx.fill(); ctx.restore();
        });
        if (st.waiting.length > max) {
          const [cx, cy] = at(max - 1);
          ctx.fillStyle = late ? T.bad : T.ink; ctx.font = `700 ${Math.round(gs * 2.3)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText("+" + (st.waiting.length - max + 1), cx, cy);
        }
      }
    }

    // Its name.
    if (z > 0.52 || hub || st.id === look.selStation || look.poster) {
      const fs = Math.round(Math.max(10, Math.min(13.5, z * 11)) * (hub ? 1.08 : 1));
      ctx.font = `${hub ? 700 : 600} ${fs}px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
      const gap = r + (hub ? 9 : 5);
      let tx = x, ty = y;
      if (side === 0) { tx += gap; ctx.textAlign = "left"; ctx.textBaseline = "middle"; }
      else if (side === 1) { tx -= gap; ctx.textAlign = "right"; ctx.textBaseline = "middle"; }
      else if (side === 2) { ty += gap; ctx.textAlign = "center"; ctx.textBaseline = "top"; }
      else { ty -= gap; ctx.textAlign = "center"; ctx.textBaseline = "bottom"; }
      ctx.lineWidth = 3.5; ctx.strokeStyle = look.dark ? "rgba(16,22,29,.85)" : "rgba(255,255,255,.9)"; ctx.lineJoin = "round";
      ctx.strokeText(st.name, tx, ty);
      ctx.fillStyle = T.ink; ctx.fillText(st.name, tx, ty);
    }
  }
}
