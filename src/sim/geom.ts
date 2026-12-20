// Maps and track geometry: where the ground is water or mountain, how a track runs
// between two stations (straight, with one 45° corner, like on a network map), and where tracks cross.

import type { MapData } from "./types";

export interface Ground { cell: number; cols: number; rows: number; cells: Uint8Array }

const grounds = new Map<string, Ground>();
export function groundOf(map: MapData): Ground {
  let g = grounds.get(map.id);
  if (g) return g;
  const { cell, cols, rows, data } = map.grid;
  const cells = new Uint8Array(cols * rows);
  let i = 0;
  for (const run of data.split(".")) {
    if (!run) continue;
    const v = run.charCodeAt(0) - 48, n = parseInt(run.slice(1), 36);
    cells.fill(v, i, i + n);
    i += n;
  }
  g = { cell, cols, rows, cells };
  grounds.set(map.id, g);
  return g;
}

/** 0 land, 1 water, 2 mountain, 3 volcano (steep like a mountain, but no tunnel goes through). */
export function groundAt(g: Ground, x: number, y: number): number {
  const q = Math.floor(x / g.cell), r = Math.floor(y / g.cell);
  if (q < 0 || r < 0 || q >= g.cols || r >= g.rows) return 0;
  return g.cells[r * g.cols + q];
}

export interface Path {
  /** x0, y0, x1, y1 … */
  pts: number[];
  /** Length up to each point. */
  at: number[];
  len: number;
  water: number;
  mountain: number;
  /** How much of the steep part is volcano. */
  volcano: number;
  /** Stretches [from, to, kind] of water (1) and mountain (2) along the path. */
  runs: [number, number, number][];
}

const FILLET = 14;

/** The corner points of the two ways from a to b. */
function corner(ax: number, ay: number, bx: number, by: number, opt: 0 | 1): [number, number] | null {
  const dx = bx - ax, dy = by - ay, adx = Math.abs(dx), ady = Math.abs(dy);
  const diag = Math.min(adx, ady), straight = Math.max(adx, ady) - diag;
  if (diag < 3 || straight < 3) return null;
  const sx = Math.sign(dx), sy = Math.sign(dy);
  if (opt === 1) return [ax + sx * diag, ay + sy * diag];
  return adx > ady ? [ax + sx * straight, ay] : [ax, ay + sy * straight];
}

export function makePath(g: Ground, ax: number, ay: number, bx: number, by: number, opt: 0 | 1): Path {
  const pts: number[] = [ax, ay];
  const c = corner(ax, ay, bx, by, opt);
  if (c) {
    const [cx, cy] = c;
    const l1 = Math.hypot(cx - ax, cy - ay), l2 = Math.hypot(bx - cx, by - cy);
    const r = Math.min(FILLET, l1 * 0.45, l2 * 0.45);
    const p1x = cx - ((cx - ax) / l1) * r, p1y = cy - ((cy - ay) / l1) * r;
    const p2x = cx + ((bx - cx) / l2) * r, p2y = cy + ((by - cy) / l2) * r;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, u = 1 - t;
      pts.push(u * u * p1x + 2 * u * t * cx + t * t * p2x, u * u * p1y + 2 * u * t * cy + t * t * p2y);
    }
  }
  pts.push(bx, by);
  const at: number[] = [0];
  let len = 0;
  for (let i = 2; i < pts.length; i += 2) {
    len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    at.push(len);
  }
  const path: Path = { pts, at, len, water: 0, mountain: 0, volcano: 0, runs: [] };
  // What it runs over. Short stretches (a river mouth, a foothill) don't count.
  const STEPS = Math.max(2, Math.ceil(len / 2));
  let kind = 0, from = 0, hot = 0;
  const close = (to: number) => {
    const l = to - from;
    if (kind === 1 && l >= 9) { path.water += l; path.runs.push([from, to, 1]); }
    if (kind === 2 && l >= 7) { path.mountain += l; path.volcano += hot; path.runs.push([from, to, 2]); }
    hot = 0;
  };
  for (let s = 0; s <= STEPS; s++) {
    const d = (s / STEPS) * len;
    const p = pointAt(path, d);
    const raw = d < 9 || d > len - 9 ? 0 : groundAt(g, p.x, p.y);
    const k = raw === 3 ? 2 : raw;
    if (k !== kind) { close(d); kind = k; from = d; }
    if (raw === 3) hot += len / STEPS;
  }
  close(len);
  return path;
}

export function pointAt(path: Path, d: number): { x: number; y: number; a: number } {
  const { pts, at } = path;
  if (d <= 0) return { x: pts[0], y: pts[1], a: Math.atan2(pts[3] - pts[1], pts[2] - pts[0]) };
  const n = at.length;
  if (d >= path.len) return { x: pts[n * 2 - 2], y: pts[n * 2 - 1], a: Math.atan2(pts[n * 2 - 1] - pts[n * 2 - 3], pts[n * 2 - 2] - pts[n * 2 - 4]) };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid] <= d) lo = mid; else hi = mid; }
  const t = (d - at[lo]) / (at[hi] - at[lo] || 1);
  const x0 = pts[lo * 2], y0 = pts[lo * 2 + 1], x1 = pts[hi * 2], y1 = pts[hi * 2 + 1];
  return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a: Math.atan2(y1 - y0, x1 - x0) };
}

/** How far (along the path) the point nearest to x,y is, and how far away. */
export function nearestOn(path: Path, x: number, y: number): { d: number; dist: number } {
  const { pts, at } = path;
  let best = Infinity, bd = 0;
  for (let i = 0; i < at.length - 1; i++) {
    const x0 = pts[i * 2], y0 = pts[i * 2 + 1], x1 = pts[i * 2 + 2], y1 = pts[i * 2 + 3];
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
    const px = x0 + dx * t, py = y0 + dy * t;
    const dist = Math.hypot(px - x, py - y);
    if (dist < best) { best = dist; bd = at[i] + Math.sqrt(l2) * t; }
  }
  return { d: bd, dist: best };
}

/** Where two paths cross: distance along each. Shared ends don't count. */
export function crossingsOf(p: Path, q: Path): { dp: number; dq: number; x: number; y: number }[] {
  const out: { dp: number; dq: number; x: number; y: number }[] = [];
  const END = 13;
  for (let i = 0; i < p.at.length - 1; i++) {
    const ax = p.pts[i * 2], ay = p.pts[i * 2 + 1], bx = p.pts[i * 2 + 2], by = p.pts[i * 2 + 3];
    for (let j = 0; j < q.at.length - 1; j++) {
      const cx = q.pts[j * 2], cy = q.pts[j * 2 + 1], dx = q.pts[j * 2 + 2], dy = q.pts[j * 2 + 3];
      const r1 = bx - ax, r2 = by - ay, s1 = dx - cx, s2 = dy - cy;
      const den = r1 * s2 - r2 * s1;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * s2 - (cy - ay) * s1) / den, u = ((cx - ax) * r2 - (cy - ay) * r1) / den;
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const dp = p.at[i] + (p.at[i + 1] - p.at[i]) * t, dq = q.at[j] + (q.at[j + 1] - q.at[j]) * u;
      if (dp < END || dp > p.len - END || dq < END || dq > q.len - END) continue;
      if (out.some((o) => Math.abs(o.dp - dp) < 6)) continue;
      out.push({ dp, dq, x: ax + r1 * t, y: ay + r2 * t });
    }
  }
  return out;
}

/** How much of path p runs along path q (same place, same direction): for picking the tidier corner. */
export function overlap(p: Path, q: Path): number {
  let n = 0;
  const steps = Math.ceil(p.len / 8);
  for (let s = 1; s < steps; s++) {
    const d = (s / steps) * p.len;
    if (d < 14 || d > p.len - 14) continue;
    const a = pointAt(p, d);
    if (nearestOn(q, a.x, a.y).dist < 3.5) n++;
  }
  return n * 8;
}
