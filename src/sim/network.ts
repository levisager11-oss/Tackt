// A network as plain data, for sharing on Toki: which stations are open, the track, the lines and their trains.
// Opening one builds it as a free-build round, so others can look at it and build on a copy.
// The data comes from other players: anything that does not fit the map is left out, never trusted.

import { Game } from "./game";
import { COUNTRIES, MAX_LINES } from "./rules";
import { TRAIN_TYPES, type MapData, type Segment, type TrainType } from "./types";

export interface NetworkData {
  v: 1;
  /** The country. */
  c: string;
  /** Open stations, by name. */
  st: string[];
  /** Stations the player made hubs. */
  hub: string[];
  /** Track: from, to, which corner, and 1 double, 2 tunnel, 4 ferry. */
  seg: [string, string, 0 | 1, number][];
  /** Lines: colour and stops. */
  ln: [number, string[]][];
  /** Trains: line, type, wagons. */
  tr: [number, TrainType, number][];
  /** Flyovers, where they are. */
  fly: [number, number][];
}

export const MAX_TRAINS = 150;

export function networkOf(g: Game): NetworkData {
  const s = g.s, name = (i: number) => s.stations[i].name;
  const lines = s.lines.filter((l) => l.stops.length > 1);
  return {
    v: 1, c: s.country,
    st: s.stations.filter((x) => x.open).map((x) => x.name),
    hub: s.stations.filter((x) => x.built).map((x) => x.name),
    seg: s.segments.map((x) => [name(x.a), name(x.b), x.opt, (x.double ? 1 : 0) | (x.tunnel ? 2 : 0) | (x.ferry ? 4 : 0)]),
    ln: lines.map((l) => [l.color, l.stops.map(name)]),
    tr: s.trains.filter((t) => lines.includes(s.lines[t.line])).map((t) => [lines.indexOf(s.lines[t.line]), t.type, t.wagons]),
    fly: g.crossings.filter((c) => s.flyovers[c.key] != null).map((c) => [Math.round(c.x), Math.round(c.y)]),
  };
}

/** Reads a shared network. Null if it is not one, or is for a country the game does not have. */
export function readNetwork(text: string): NetworkData | null {
  try {
    const d = JSON.parse(text) as NetworkData;
    if (!d || d.v !== 1 || !COUNTRIES.some((c) => c.id === d.c)) return null;
    for (const k of ["st", "hub", "seg", "ln", "tr", "fly"] as const) if (!Array.isArray(d[k])) return null;
    return d;
  } catch { return null; }
}

/** A free-build round with the network built in it. */
export function buildNetwork(map: MapData, d: NetworkData, seed: number): Game {
  const g = new Game(map, undefined, { mode: "free", difficulty: "normal", seed });
  const s = g.s;
  const byName = new Map(s.stations.map((x) => [x.name, x]));
  const st = (n: unknown) => (typeof n === "string" ? byName.get(n) : undefined);
  for (const x of s.stations) x.open = false;
  for (const n of d.st) { const x = st(n); if (x) { x.open = true; x.openedAt = -99; } }
  for (const n of d.hub) { const x = st(n); if (x && x.open && x.kind !== "cargo") x.built = true; }
  const k = (a: number, b: number) => (a < b ? a + "-" + b : b + "-" + a);
  const have = new Set<string>();
  for (const row of d.seg) {
    if (!Array.isArray(row)) continue;
    const a = st(row[0]), b = st(row[1]);
    if (!a || !b || a === b || !a.open || !b.open || have.has(k(a.id, b.id))) continue;
    have.add(k(a.id, b.id));
    const f = Number(row[3]) | 0;
    const seg: Segment = { id: s.nextId++, a: Math.min(a.id, b.id), b: Math.max(a.id, b.id), opt: row[2] === 1 ? 1 : 0, double: !!(f & 1), tunnel: !!(f & 2), paidBridge: 0, paidDouble: 0, paidTunnel: 0 };
    if (f & 4 && g.c.mods.ferries) seg.ferry = true;
    s.segments.push(seg);
  }
  s.lines = [];
  for (const row of d.ln.slice(0, MAX_LINES)) {
    if (!Array.isArray(row) || !Array.isArray(row[1])) continue;
    const stops: number[] = [];
    for (const n of row[1]) { const x = st(n); if (x && x.open) stops.push(x.id); }
    // Every leg needs its track; a line that calls at a station twice (other than closing a circle) is cut there.
    const ok: number[] = [];
    for (const id of stops) {
      const prev = ok[ok.length - 1];
      const loop = ok.length > 2 && id === ok[0];
      if (ok.includes(id) && !loop) break;
      if (ok.length && !have.has(k(prev, id))) break;
      ok.push(id);
      if (loop) break;
    }
    const color = Math.max(0, Math.min(7, Number(row[0]) | 0));
    s.lines.push({ id: s.lines.length, color, stops: ok.length > 1 ? ok : [] });
  }
  while (s.lines.length < 3) s.lines.push({ id: s.lines.length, color: (s.lines.length + g.c.first) % 8, stops: [] });
  s.ownedLines = s.lines.length;
  g.rebuild();
  for (const row of d.tr.slice(0, MAX_TRAINS)) {
    if (!Array.isArray(row)) continue;
    const [li, type, wagons] = row;
    if (!TRAIN_TYPES.includes(type) || !s.lines[li] || s.lines[li].stops.length < 2) continue;
    if (!g.addTrain(li, type).ok) continue;
    const t = s.trains[s.trains.length - 1];
    t.wagons = Math.max(0, Math.min(g.maxWagons(type), Number(wagons) | 0));
  }
  for (const [x, y] of d.fly) {
    const c = g.crossings.find((c) => Math.abs(c.x - x) < 3 && Math.abs(c.y - y) < 3);
    if (c) s.flyovers[c.key] = 0;
  }
  // A fresh clock: the copy runs from the morning, with more stations to come.
  s.stats.trainsPlaced = 0;
  s.nextStationAt = 40;
  g.rebuild();
  return g;
}
