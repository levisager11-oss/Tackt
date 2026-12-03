// A simple computer player. It is not part of the game: tests use it to play whole rounds,
// to catch rule bugs and to check that the countries are neither too easy nor impossible.

import type { Game } from "./game";
import { TRAINS } from "./rules";
import type { Line, Station } from "./types";

const d2 = (a: Station, b: Station) => Math.hypot(a.x - b.x, a.y - b.y);

export class Bot {
  private last = -9;
  /** 0 … 1: how much of its money the bot is willing to spend on more trains. */
  constructor(protected g: Game, private skill = 1) {}

  act() {
    const g = this.g, s = g.s;
    if (s.offer) { this.pick(); return; }
    if (s.t - this.last < 2.5) return;
    this.last = s.t;
    this.connect();
    this.staff();
    this.relieve();
  }

  private pick() {
    const g = this.g, s = g.s;
    const want = ["line", "hsr", "express", "regio", "double", "wagons", "subsidy", "patience", "fares", "doors", "signals", "hub", "freight", "railcar", "tunnel", "flyover"];
    let best = 0, rank = 99;
    s.offer!.forEach((id, i) => { const r = want.indexOf(id); if (r >= 0 && r < rank) { rank = r; best = i; } });
    g.pick(best);
  }

  protected onLine(id: number): Line[] { return this.g.s.lines.filter((l) => l.stops.includes(id)); }

  protected connect() {
    const g = this.g, s = g.s;
    const open = s.stations.filter((x) => x.open);
    const loose = open.filter((x) => !this.onLine(x.id).length);
    for (const st of loose) {
      const linked = open.filter((x) => x.id !== st.id && this.onLine(x.id).length);
      const freeLine = s.lines.find((l) => l.stops.length === 0);
      if (!linked.length) {
        // The very first line: join the nearest two.
        const other = open.filter((x) => x.id !== st.id).sort((a, b) => d2(a, st) - d2(b, st))[0];
        if (other && freeLine) g.setLine(freeLine.id, [st.id, other.id]);
        continue;
      }
      if (st.kind === "cargo" || st.kind === "peak") {
        // Their own short line: a freight train, or a railcar up the mountain.
        // Freight is extra income: only once the passenger network has lines to spare.
        if (st.kind === "cargo" && (s.ownedLines < 5 || loose.some((x) => x.kind !== "cargo"))) continue;
        let line = freeLine;
        if (!line && g.buyLine().ok) line = s.lines.find((l) => l.stops.length === 0);
        if (!line) continue;
        const targets = linked.filter((x) => (st.kind === "cargo" ? g.takesCrates(x) : x.kind !== "cargo")).sort((a, b) => d2(a, st) - d2(b, st));
        if (targets[0] && g.setLine(line.id, [st.id, targets[0].id]).ok) g.addTrain(line.id, st.kind === "cargo" ? "freight" : "railcar");
        continue;
      }
      // Extend the line whose end is nearest, if that is not much of a detour.
      let best: { line: Line; stops: number[]; cost: number } | null = null;
      for (const line of s.lines) {
        if (line.stops.length < 2 || g.isLoop(line)) continue;
        if (s.trains.some((t) => t.line === line.id && (t.type === "freight" || t.type === "railcar"))) continue;
        const a = s.stations[line.stops[0]], b = s.stations[line.stops[line.stops.length - 1]];
        const opts: [number[], number][] = [[[st.id, ...line.stops], d2(a, st)], [[...line.stops, st.id], d2(b, st)]];
        for (let i = 0; i + 1 < line.stops.length; i++) {
          const p = s.stations[line.stops[i]], q = s.stations[line.stops[i + 1]];
          opts.push([[...line.stops.slice(0, i + 1), st.id, ...line.stops.slice(i + 1)], d2(p, st) + d2(q, st) - d2(p, q) + 25]);
        }
        for (const [stops, cost] of opts) {
          const penalty = cost + line.stops.length * 14 + Math.max(0, line.stops.length - 6) * 60;
          if (!best || penalty < best.cost) best = { line, stops, cost: penalty };
        }
      }
      const near = linked.sort((a, b) => d2(a, st) - d2(b, st))[0];
      const newLineCost = d2(near, st) + 60;
      let spare = freeLine;
      if (!spare && best && best.cost > newLineCost + 40 && s.money > g.price("line") + 60 && g.buyLine().ok) spare = s.lines.find((l) => l.stops.length === 0);
      if (spare && (!best || newLineCost < best.cost)) {
        if (g.setLine(spare.id, [st.id, near.id]).ok) continue;
      }
      if (best) {
        let r = g.setLine(best.line.id, best.stops);
        if (!r.ok && r.needTunnel) r = g.setLine(best.line.id, best.stops, true);
        if (r.ok) continue;
      }
      if (!freeLine && s.money > g.price("line") + 150 && g.buyLine().ok) {
        const line = s.lines.find((l) => l.stops.length === 0)!;
        g.setLine(line.id, [st.id, near.id]);
      }
    }
  }

  protected staff() {
    const g = this.g, s = g.s;
    for (const line of s.lines) {
      if (line.stops.length < 2) continue;
      if (s.trains.some((t) => t.line === line.id)) continue;
      const cargo = line.stops.some((id) => s.stations[id].kind === "cargo");
      const type = g.lineSteep(line) ? "railcar" : cargo ? "freight" : "regio";
      g.addTrain(line.id, type);
    }
  }

  /** Long lines with hubs get an express, once there is money to spare. */
  private fast(reserve: number) {
    const g = this.g, s = g.s;
    if (!s.unlocked.express) return;
    for (const line of s.lines) {
      if (line.stops.length < 5 || g.lineSteep(line)) continue;
      const trains = s.trains.filter((t) => t.line === line.id);
      if (!trains.length || trains.some((t) => t.type !== "regio")) continue;
      const hubs = line.stops.filter((id) => g.isHub(s.stations[id])).length;
      if (hubs < 2) continue;
      if (s.depot.express > 0 || s.money > g.price("express") + reserve + 150) { g.addTrain(line.id, "express"); return; }
    }
  }

  protected relieve() {
    const g = this.g, s = g.s;
    const loose = s.stations.some((x) => x.open && x.kind !== "cargo" && !this.onLine(x.id).length);
    const reserve = 60 + 140 * (1 - this.skill) + (loose ? g.price("line") + 80 : 0);
    this.fast(reserve);
    // The line with the most people waiting per seat gets help.
    let worst: Line | null = null, load = 0;
    for (const line of s.lines) {
      if (line.stops.length < 2) continue;
      const trains = s.trains.filter((t) => t.line === line.id);
      if (!trains.length || trains[0].type === "freight") continue;
      const seats = trains.reduce((a, t) => a + g.capacity(t), 0);
      const waiting = new Set(line.stops).size ? [...new Set(line.stops)].reduce((a, id) => a + s.stations[id].waiting.length, 0) : 0;
      const l = waiting / seats;
      if (l > load) { load = l; worst = line; }
    }
    if (!worst || load < 0.9) return;
    const trains = s.trains.filter((t) => t.line === worst!.id);
    const steep = g.lineSteep(worst);
    const type = steep ? "railcar" : "regio";
    const segs = g.lineSegs.get(worst.id) ?? [];
    const perSeg = trains.length / Math.max(1, segs.length);
    if (s.depot[type] > 0 && perSeg < 1.2) { g.addTrain(worst.id, type); return; }
    if (!steep && s.depot.express > 0 && s.unlocked.express && perSeg < 1.2 && worst.stops.length >= 4) { g.addTrain(worst.id, "express"); return; }
    const short = trains.filter((t) => t.wagons < g.maxWagons(t.type)).sort((a, b) => a.wagons - b.wagons)[0];
    if (short && (s.depotWagons > 0 || s.money > g.price("wagon") + reserve)) { g.addWagon(short.id); return; }
    if (perSeg < 0.9 && s.money > TRAINS[type].price + reserve) { g.addTrain(worst.id, type); return; }
    // Single track is the bottleneck: double the longest piece.
    const single = segs.filter((x) => !x.double).sort((a, b) => g.paths.get(b.id)!.len - g.paths.get(a.id)!.len)[0];
    if (single && (s.vouchers.double > 0 || s.money > g.price("double", single) + reserve)) g.upgrade(single.id, "double");
  }
}
