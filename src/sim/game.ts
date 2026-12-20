// One round of Tackt: the rules that move time forward, and everything the player can do.
// No drawing and no browser here, so tests can play whole rounds.

import { crossingsOf, groundOf, makePath, nearestOn, overlap, pointAt, type Ground, type Path } from "./geom";
import {
  BASE, CARDS, COST, DAILY_DAYS, DAY, DAYS_PER_SEASON, DIFF, DRAW, FERRY, GUIDE_TARGET, HSR_SLOW, LINE_PRICES, MAX_LINES, SENDS,
  STEEP_SPEED, TRAINS, WAGON_LEN, WAGON_PRICE, cardById, countryById, type Country,
} from "./rules";
import {
  PASSENGER_KINDS, TRAIN_TYPES,
  type Difficulty, type Kind, type Line, type MapData, type Mode, type Passenger, type Result, type Season, type Segment,
  type SimEvent, type State, type Station, type Train, type TrainType,
} from "./types";

export const SAVE_VERSION = 4;

export interface Crossing { key: string; s1: number; s2: number; d1: number; d2: number; x: number; y: number }
export interface NewGame { mode: Mode; difficulty: Difficulty; seed: number; twist?: string }
export interface Plan extends Result {
  needTunnel?: boolean; created?: number;
  /** The new tracks, and the tracks (by station pair) that get a tunnel. */
  lay?: { a: number; b: number; opt: 0 | 1; path: Path; bridge: number; ferry: boolean }[]; dig?: string[];
}

const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const key = (a: number, b: number) => (a < b ? a + "-" + b : b + "-" + a);
const INF = 1e9;

export class Game {
  s!: State;
  readonly map: MapData;
  readonly g: Ground;
  readonly c: Country;

  // Worked out from the state, never saved.
  paths = new Map<number, Path>();
  segByKey = new Map<string, Segment>();
  segById = new Map<number, Segment>();
  crossings: Crossing[] = [];
  crossBySeg = new Map<number, Crossing[]>();
  dist: Record<string, Float64Array> = {};
  /** Segments a line runs over, in order. */
  lineSegs = new Map<number, Segment[]>();
  private onSeg = new Map<number, Train[]>();
  private kindsOpen: Kind[] = [];
  private lastWarn = 0;

  constructor(map: MapData, state?: State, opts?: NewGame) {
    this.map = map;
    this.g = groundOf(map);
    this.c = countryById(map.id);
    if (state) this.load(state);
    else { this.s = this.fresh(opts!); if (this.guide) this.seedGuide(); }
    this.rebuild();
  }

  // ───────────────────────── start ─────────────────────────

  private fresh(o: NewGame): State {
    const c = this.c, d = DIFF[o.difficulty], free = o.mode === "free";
    const twist = o.twist ?? "";
    const stations: Station[] = this.map.stations.map((m, id) => ({
      id, name: m.name, kind: m.kind, x: m.x, y: m.y, hub: m.hub, built: false,
      open: this.map.start.includes(m.name), openedAt: -99, waiting: [], crates: 0, spawnAcc: 0,
    }));
    let money = o.mode === "guide" ? 600 : BASE.startMoney * d.money;
    if (twist === "tight-budget") money *= 0.5;
    if (twist === "rich") money *= 3;
    const unlocked = {} as Record<TrainType, boolean>;
    for (const t of TRAIN_TYPES) unlocked[t] = free || c.unlock[t] <= 0;
    if (twist === "freight-boom") unlocked.freight = true;
    if (twist === "regio-only") { unlocked.express = unlocked.hsr = unlocked.freight = false; }
    return {
      v: SAVE_VERSION, country: c.id, mode: o.mode, difficulty: o.difficulty, seed: o.seed, twist,
      // The guided first line starts in daylight, just before the morning rush.
      rng: (o.seed ^ 0x9e3779b9) >>> 0, t: o.mode === "guide" ? 12 : 0, day: 0, money: Math.round(money), satisfaction: BASE.satStart, zeroFor: 0,
      over: false, won: 0, stations, segments: [], lines: [0, 1, 2].map((id) => ({ id, color: (id + c.first) % 8, stops: [] })), trains: [],
      flyovers: {}, locks: {}, ownedLines: 3, depot: { regio: 3, express: 0, freight: 0, hsr: 0, railcar: 0 }, depotWagons: 0,
      unlocked, vouchers: { double: 0, tunnel: 0, flyover: 0, hub: 0 }, perks: { patience: 0, doors: 0, signals: 0, fares: 0 },
      offer: null, nextStationAt: o.mode === "guide" ? 28 : BASE.firstStation, nextId: 1, returned: 0,
      stats: {
        delivered: 0, onTime: 0, late: 0, crates: 0, earned: 0, spent: 0, dayDelivered: 0, dayOnTime: 0, dayBestDelivered: 0,
        trainsPlaced: 0, tunnels: 0, bridges: 0, bestDayPunctual: 0, onlyRegio: true, longestLine: 0, peaks: 0, ferries: 0,
      },
      crowd: 1, events: [],
    };
  }

  load(state: State) {
    // Rounds saved before 2.0 have no ferry count.
    state.stats.ferries ??= 0;
    this.s = state;
    this.rebuild();
  }

  /** The guided first line: travellers are waiting from the start, so the first train has someone to carry. */
  private seedGuide() {
    const s = this.s, open = s.stations.filter((x) => x.open);
    for (const st of open) {
      const other = open.find((x) => x !== st);
      if (!other) continue;
      for (let i = 0; i < (st.kind === "capital" ? 3 : 2); i++) st.waiting.push({ dest: other.kind, wait: 0, patience: this.patience() * 2, late: false, from: st.id });
    }
  }

  get free() { return this.s.mode === "free"; }
  get guide() { return this.s.mode === "guide"; }
  /** Autumn harvest (Argentina): busier freight yards that pay double. */
  get harvest() { return this.c.mods.harvest && this.season === "autumn"; }
  get diff() { return DIFF[this.s.difficulty]; }

  private rnd(): number {
    let a = (this.s.rng + 0x6d2b79f5) | 0;
    this.s.rng = a >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ───────────────────────── what follows from the state ─────────────────────────

  rebuild() {
    const s = this.s;
    this.paths.clear(); this.segByKey.clear(); this.segById.clear();
    for (const seg of s.segments) {
      const a = s.stations[seg.a], b = s.stations[seg.b];
      this.paths.set(seg.id, makePath(this.g, a.x, a.y, b.x, b.y, seg.opt));
      this.segByKey.set(key(seg.a, seg.b), seg);
      this.segById.set(seg.id, seg);
    }
    this.lineSegs.clear();
    for (const line of s.lines) {
      const segs: Segment[] = [];
      for (let i = 0; i + 1 < line.stops.length; i++) segs.push(this.segByKey.get(key(line.stops[i], line.stops[i + 1]))!);
      this.lineSegs.set(line.id, segs);
    }
    // Crossings.
    this.crossings = [];
    this.crossBySeg.clear();
    const segs = s.segments;
    for (let i = 0; i < segs.length; i++)
      for (let j = i + 1; j < segs.length; j++) {
        const p = segs[i], q = segs[j];
        if (p.a === q.a || p.a === q.b || p.b === q.a || p.b === q.b) continue;
        const found = crossingsOf(this.paths.get(p.id)!, this.paths.get(q.id)!);
        found.forEach((f, k) => {
          const cr: Crossing = { key: `${p.id}_${q.id}_${k}`, s1: p.id, s2: q.id, d1: f.dp, d2: f.dq, x: f.x, y: f.y };
          this.crossings.push(cr);
          for (const id of [p.id, q.id]) { const l = this.crossBySeg.get(id); if (l) l.push(cr); else this.crossBySeg.set(id, [cr]); }
        });
      }
    // Flyovers whose crossing is gone are paid back in part.
    for (const k of Object.keys(s.flyovers))
      if (!this.crossings.some((cr) => cr.key === k)) { this.gain(s.flyovers[k] * COST.refund, false); delete s.flyovers[k]; }
    for (const k of Object.keys(s.locks)) if (!this.crossings.some((cr) => cr.key === k)) delete s.locks[k];
    this.indexTrains();
    this.route();
  }

  /** Hubs: big real cities and stations the player expanded. */
  isHub(st: Station) { return st.hub || st.built; }
  takesCrates(st: Station) { return st.kind !== "cargo" && (this.isHub(st) || st.kind === "city" || st.kind === "capital"); }
  isLoop(line: Line) { return line.stops.length > 3 && line.stops[0] === line.stops[line.stops.length - 1]; }

  /** Does this kind of train stop at stop i of its line? */
  serves(type: TrainType, line: Line, i: number): boolean {
    const st = this.s.stations[line.stops[i]];
    const end = !this.isLoop(line) && (i === 0 || i === line.stops.length - 1);
    if (type === "freight") return st.kind === "cargo" || this.takesCrates(st) || end;
    if (st.kind === "cargo") return end;
    if (type === "express" || type === "hsr") return this.isHub(st) || end;
    return true;
  }

  /** The stop after stop i, turning round at the ends. */
  private after(line: Line, i: number, dir: 1 | -1): { i: number; dir: 1 | -1 } {
    const n = line.stops.length;
    if (this.isLoop(line)) return { i: (i + dir + (n - 1)) % (n - 1), dir };
    if (i + dir < 0 || i + dir >= n) dir = -dir as 1 | -1;
    return { i: i + dir, dir };
  }

  private speedOn(type: TrainType, seg: Segment): number {
    const spec = TRAINS[type];
    let v = type === "hsr" && !seg.double ? HSR_SLOW : spec.speed;
    if (this.isSteep(seg)) v *= STEEP_SPEED;
    if (!seg.tunnel && this.c.mods.winterSlow < 1 && this.season === "winter") v *= this.c.mods.winterSlow;
    return v;
  }

  /** How long a train takes over a track (a ferry crossing is slow). */
  segTime(type: TrainType, seg: Segment): number {
    const p = this.paths.get(seg.id)!, v = this.speedOn(type, seg);
    if (!seg.ferry || !p.water) return p.len / v;
    return (p.len - p.water) / v + p.water / Math.min(v, FERRY.speed);
  }

  isSteep(seg: Segment) { return !seg.tunnel && this.paths.get(seg.id)!.mountain > 0; }
  lineSteep(line: Line) { return (this.lineSegs.get(line.id) ?? []).some((x) => this.isSteep(x)); }

  /** From stop i in direction dir: the next stop this train serves, and how long it takes to get there. */
  private nextServed(type: TrainType, line: Line, i: number, dir: 1 | -1): { i: number; dir: 1 | -1; time: number } {
    let time = 0;
    let cur = { i, dir };
    for (let n = 0; n < line.stops.length * 2 + 2; n++) {
      const nx = this.after(line, cur.i, cur.dir);
      const seg = this.segByKey.get(key(line.stops[cur.i], line.stops[nx.i]));
      if (seg) time += this.segTime(type, seg);
      cur = nx;
      if (this.serves(type, line, cur.i)) break;
    }
    return { ...cur, time: time + 2.5 };
  }

  /** How long it takes from every station to the nearest station of each kind (by the trains that run). */
  private route() {
    const s = this.s, n = s.stations.length;
    const adj: { to: number; w: number }[][] = Array.from({ length: n }, () => []);
    for (const line of s.lines) {
      if (line.stops.length < 2) continue;
      const types = new Set<TrainType>();
      for (const t of s.trains) if (t.line === line.id && t.type !== "freight") types.add(t.type);
      const loop = this.isLoop(line);
      for (const type of types) {
        let prev = -1, acc = 0;
        const last = loop ? line.stops.length - 1 : line.stops.length;
        const link = (a: number, b: number, w: number) => { adj[a].push({ to: b, w }); adj[b].push({ to: a, w }); };
        let first = -1, firstAcc = 0;
        for (let i = 0; i < last; i++) {
          if (i > 0) { const seg = this.segByKey.get(key(line.stops[i - 1], line.stops[i]))!; acc += this.segTime(type, seg); }
          if (!this.serves(type, line, i)) continue;
          if (prev >= 0) link(line.stops[prev], line.stops[i], acc + 2.5);
          else { first = i; firstAcc = acc; }
          prev = i; acc = 0;
        }
        if (loop && prev >= 0 && first >= 0 && prev !== first) {
          const seg = this.segByKey.get(key(line.stops[last - 1], line.stops[last]))!;
          link(line.stops[prev], line.stops[first], acc + this.segTime(type, seg) + firstAcc + 2.5);
        }
      }
    }
    this.kindsOpen = PASSENGER_KINDS.filter((k) => s.stations.some((st) => st.open && st.kind === k));
    for (const kind of PASSENGER_KINDS) {
      const d = new Float64Array(n).fill(INF);
      const done = new Uint8Array(n);
      for (const st of s.stations) if (st.open && st.kind === kind) d[st.id] = 0;
      for (;;) {
        let u = -1, best = INF;
        for (let i = 0; i < n; i++) if (!done[i] && d[i] < best) { best = d[i]; u = i; }
        if (u < 0) break;
        done[u] = 1;
        for (const e of adj[u]) if (d[u] + e.w < d[e.to]) d[e.to] = d[u] + e.w;
      }
      this.dist[kind] = d;
    }
  }

  // ───────────────────────── numbers that depend on the country, the difficulty and the day ─────────────────────────

  get season(): Season {
    const i = Math.floor(this.s.day / DAYS_PER_SEASON) + (this.c.south ? 2 : 0);
    return SEASONS[i % 4];
  }
  /** Hour of the day, 0–24. A day starts at five in the morning. */
  get hour(): number { return (5 + (24 * (this.s.t % DAY)) / DAY) % 24; }

  patience(): number {
    const s = this.s;
    return BASE.patience * this.c.mods.patience * this.diff.patience * (1 + 0.12 * s.perks.patience) * (s.twist === "impatient" ? 0.75 : 1);
  }
  capacity(t: Train): number {
    return Math.round(TRAINS[t.type].cap * (1 + t.wagons) * (t.type === "freight" ? 1 : this.c.mods.capacity));
  }
  trainLen(t: Train): number { return TRAINS[t.type].len + t.wagons * WAGON_LEN; }
  maxWagons(type: TrainType): number { return this.s.twist === "short-trains" ? Math.min(1, TRAINS[type].maxWagons) : TRAINS[type].maxWagons; }

  private rush(): number {
    const h = this.hour;
    const bell = (c: number, w: number) => Math.exp(-((h - c) * (h - c)) / (2 * w * w));
    const day = h < 5.5 ? 0.3 : h > 22.5 ? 0.35 : 1;
    const mul = this.c.mods.rush * (this.s.twist === "double-rush" ? 2 : 1);
    return day * 0.72 + mul * 1.15 * (bell(8, 1.1) + bell(17.5, 1.3));
  }
  isRush(): boolean { const h = this.hour; return (h > 6.6 && h < 9.4) || (h > 16 && h < 19); }

  price(what: "double" | "tunnel" | "bridge" | "flyover" | "hub" | "wagon" | "line" | TrainType, seg?: Segment): number {
    if (this.free) return 0;
    const m = this.c.mods;
    const p = seg ? this.paths.get(seg.id)! : null;
    switch (what) {
      case "double": return Math.round(p!.len * COST.double * m.doubleCost * (1 + (p!.water + (seg!.tunnel ? p!.mountain : 0)) / p!.len * 0.6) / 5) * 5;
      case "tunnel": return Math.round(p!.mountain * COST.tunnel * m.tunnelCost / 5) * 5;
      // Over water: a bridge, or in ferry country a ferry first and the bridge later at its full price.
      case "bridge": return Math.round(p!.water * COST.bridge * m.bridgeCost / 5) * 5;
      case "flyover": return COST.flyover;
      case "hub": return COST.hub;
      case "wagon": return WAGON_PRICE;
      case "line": return LINE_PRICES[this.s.ownedLines] ?? 0;
      case "hsr": return Math.round(TRAINS.hsr.price * m.hsrPrice / 10) * 10;
      default: return TRAINS[what].price;
    }
  }

  score(): number {
    const st = this.s.stats;
    return Math.round(st.onTime * this.diff.score);
  }
  punctuality(): number { const st = this.s.stats; return st.delivered ? st.onTime / st.delivered : 1; }

  private emit(e: SimEvent) { if (this.s.events.length < 200) this.s.events.push(e); }
  private gain(n: number, earned = true) { if (this.free) return; this.s.money += n; if (earned) this.s.stats.earned += n; }
  private pay(n: number) { if (this.free) return; this.s.money -= n; this.s.stats.spent += n; }
  private sat(d: number) {
    if (this.free) { this.s.satisfaction = 100; return; }
    this.s.satisfaction = Math.max(this.guide ? 25 : 0, Math.min(100, this.s.satisfaction + (d < 0 ? d * this.diff.loss : d)));
  }

  // ───────────────────────── time ─────────────────────────

  step(dt: number) {
    const s = this.s;
    if (s.over || s.offer) return;
    const dayBefore = Math.floor(s.t / DAY);
    s.t += dt;
    const day = Math.floor(s.t / DAY);
    if (day !== dayBefore) this.newDay(day);
    if (s.over || s.offer) return;
    if (s.t >= s.nextStationAt) this.openStation();
    this.spawn(dt);
    this.waitOnPlatforms(dt);
    this.moveTrains(dt);
    this.judge(dt);
  }

  private newDay(day: number) {
    const s = this.s, st = s.stats;
    const before = this.season;
    if (st.dayDelivered >= 100) st.bestDayPunctual = Math.max(st.bestDayPunctual, st.dayOnTime / st.dayDelivered);
    st.dayBestDelivered = Math.max(st.dayBestDelivered, st.dayDelivered);
    st.dayDelivered = 0; st.dayOnTime = 0;
    s.day = day;
    this.emit({ e: "day", day });
    if (this.season !== before) { this.emit({ e: "season", season: this.season }); this.route(); }
    if (s.mode === "daily" && day >= DAILY_DAYS) { s.over = true; s.won = 1; this.emit({ e: "over" }); return; }
    if (!this.free && s.twist !== "regio-only")
      for (const t of TRAIN_TYPES) if (!s.unlocked[t] && day >= this.c.unlock[t]) { s.unlocked[t] = true; this.emit({ e: "unlock", type: t }); }
    if (!this.free && !this.guide) s.offer = this.dealCards();
  }

  private dealCards(): string[] {
    const s = this.s;
    const pool = CARDS.filter((c) => s.day >= c.from && (!c.needs || s.unlocked[c.needs]) && !(c.id === "line" && (s.ownedLines >= MAX_LINES || s.twist === "two-lines"))
      && !(c.id === "double" && s.twist === "single-track") && !(c.id === "tunnel" && s.twist === "no-tunnels") && !(c.id === "wagons" && s.twist === "short-trains")
      && !(c.id === "patience" && s.perks.patience >= 3) && !(c.id === "doors" && s.perks.doors >= 2) && !(c.id === "signals" && s.perks.signals >= 2) && !(c.id === "fares" && s.perks.fares >= 3));
    const out: string[] = [];
    while (out.length < 3 && pool.length) {
      const total = pool.reduce((a, c) => a + c.weight, 0);
      let r = this.rnd() * total, i = 0;
      while (i < pool.length - 1 && (r -= pool[i].weight) > 0) i++;
      out.push(pool[i].id);
      pool.splice(i, 1);
    }
    return out;
  }

  /** How much cash the subsidy card is worth today. */
  subsidy(): number { return 180 + 40 * Math.min(this.s.day, 10); }

  pick(i: number): Result {
    const s = this.s;
    if (!s.offer || !s.offer[i]) return { ok: false };
    const id = s.offer[i];
    switch (id) {
      case "regio": case "express": case "freight": case "hsr": case "railcar": s.depot[id]++; break;
      case "wagons": s.depotWagons += 2; break;
      case "line": this.addLine(); break;
      case "double": s.vouchers.double++; break;
      case "tunnel": s.vouchers.tunnel++; break;
      case "flyover": s.vouchers.flyover++; break;
      case "hub": s.vouchers.hub++; break;
      case "subsidy": this.gain(this.subsidy(), false); break;
      case "patience": s.perks.patience++; break;
      case "doors": s.perks.doors++; break;
      case "signals": s.perks.signals++; break;
      case "fares": s.perks.fares++; break;
    }
    s.offer = null;
    return { ok: true, why: cardById(id).name };
  }

  private addLine() {
    const s = this.s;
    if (s.ownedLines >= MAX_LINES) return;
    s.lines.push({ id: s.ownedLines, color: (s.ownedLines + this.c.first) % 8, stops: [] });
    s.ownedLines++;
  }

  private openStation() {
    const s = this.s, c = this.c;
    const open = s.stations.filter((x) => x.open);
    s.nextStationAt = s.t + c.stationEvery * (0.85 + 0.3 * this.rnd()) * (1 + 0.025 * open.length);
    if (open.length >= c.maxStations) return;
    // The guided first line opens its stations in a set order.
    if (c.order) {
      const st = c.order.map((n) => s.stations.find((x) => x.name === n)).find((x) => x && !x.open);
      if (st) { st.open = true; st.openedAt = s.t; this.emit({ e: "station", station: st.id }); this.route(); }
      return;
    }
    const cargoOpen = open.filter((x) => x.kind === "cargo").length;
    const cargoOk = s.twist === "freight-boom" || (s.day >= c.cargoFrom && s.twist !== "regio-only");
    const pool = s.stations.filter((x) => !x.open && (x.kind !== "cargo" || (cargoOk && cargoOpen < 1 + Math.floor(open.length / 7))) && (x.kind !== "peak" || s.t > DAY * 0.6));
    if (!pool.length) return;
    const has = new Set(open.map((x) => x.kind));
    const weights = pool.map((x) => {
      let dmin = INF;
      for (const o of open) dmin = Math.min(dmin, Math.hypot(o.x - x.x, o.y - x.y));
      let w = x.hub ? 3 : x.kind === "city" || x.kind === "capital" ? 2.5 : x.kind === "town" ? 2 : x.kind === "village" ? 1.5 : x.kind === "resort" ? 1.2 : x.kind === "peak" ? 0.9 : 1.3;
      if (!has.has(x.kind)) w *= x.kind === "cargo" ? 3 : 1.9;
      // Places across the water come later, when there is money for the bridge.
      if (this.overWater(x, open)) w *= s.day < 3 ? 0.04 : 0.45;
      return w / (1 + (dmin / 170) ** 2);
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rnd() * total, i = 0;
    while (i < pool.length - 1 && (r -= weights[i]) > 0) i++;
    const st = pool[i];
    st.open = true; st.openedAt = s.t;
    this.emit({ e: "station", station: st.id });
    if (st.kind === "cargo" && !s.unlocked.freight && s.twist !== "regio-only") { s.unlocked.freight = true; this.emit({ e: "unlock", type: "freight" }); }
    if (st.kind === "peak" && !s.unlocked.railcar) { s.unlocked.railcar = true; this.emit({ e: "unlock", type: "railcar" }); }
    this.route();
  }

  /** Is this place only reachable from the open stations by a long bridge? */
  private overWater(x: Station, open: Station[]): boolean {
    const near = open.slice().sort((a, b) => Math.hypot(a.x - x.x, a.y - x.y) - Math.hypot(b.x - x.x, b.y - x.y)).slice(0, 3);
    for (const o of near) for (const opt of [0, 1] as const) if (makePath(this.g, o.x, o.y, x.x, x.y, opt).water < 25) return false;
    return near.length > 0;
  }

  private destWeights(from: Station): [Kind, number][] {
    const s = this.s, season = this.season;
    const out: [Kind, number][] = [];
    // A station on the network sends people only where trains can take them. One that is not connected yet sends them anywhere: they wait for a line.
    let linked = false;
    for (const k of this.kindsOpen) if (k !== from.kind && this.dist[k][from.id] < INF) { linked = true; break; }
    for (const k of this.kindsOpen) {
      if (k === from.kind) continue;
      if (linked && this.dist[k][from.id] >= INF) continue;
      let n = 0;
      for (const st of s.stations) if (st.open && st.kind === k) n++;
      let w = DRAW[k] * (0.55 + 0.45 * n);
      if (k === "resort") w *= season === "summer" ? 2.4 * this.c.mods.resortSummer : season === "winter" ? 0.5 : 1;
      if (k === "peak") w *= season === "winter" ? 3 : season === "summer" ? 0.7 : 1;
      out.push([k, w]);
    }
    return out;
  }

  private spawn(dt: number) {
    const s = this.s, c = this.c;
    const d = s.t / DAY;
    const grow = 1 + BASE.growth * d + BASE.growth2 * d * d + BASE.growth3 * d * d * d;
    const rate = BASE.spawn * this.rush() * grow * c.mods.spawn * this.diff.spawn * s.crowd * (s.twist === "rich" ? 2 : 1);
    const patience = this.patience();
    for (const st of s.stations) {
      if (!st.open) continue;
      if (st.kind === "cargo") {
        if (st.crates < 14) st.spawnAcc += dt * 0.055 * (1 + 0.04 * s.day) * (this.harvest ? 2 : 1);
        if (st.spawnAcc >= 1) { st.spawnAcc -= 1; st.crates++; }
        continue;
      }
      if (s.t - st.openedAt < 9 || st.waiting.length >= 70) continue;
      st.spawnAcc += dt * rate * SENDS[st.kind] * (this.isHub(st) ? 1.25 : 1);
      if (st.spawnAcc < 1) continue;
      st.spawnAcc -= 1 + this.rnd() * 0.6 - 0.3;
      const ws = this.destWeights(st);
      if (!ws.length) continue;
      let dest: Kind;
      if (c.mods.capitalPull && st.kind !== "capital" && ws.some((w) => w[0] === "capital") && this.rnd() < c.mods.capitalPull) dest = "capital";
      else {
        const total = ws.reduce((a, w) => a + w[1], 0);
        let r = this.rnd() * total, i = 0;
        while (i < ws.length - 1 && (r -= ws[i][1]) > 0) i++;
        dest = ws[i][0];
      }
      st.waiting.push({ dest, wait: 0, patience: patience * (0.9 + 0.2 * this.rnd()), late: false, from: st.id });
    }
  }

  private waitOnPlatforms(dt: number) {
    const s = this.s;
    let lateNow = 0;
    for (const st of s.stations) {
      if (!st.open) continue;
      for (const p of st.waiting) {
        p.wait += dt;
        if (p.late) lateNow++;
        else if (p.wait > p.patience) {
          p.late = true; s.stats.late++;
          this.sat(-BASE.satLate);
          if (s.t - this.lastWarn > 4) { this.lastWarn = s.t; this.emit({ e: "late", station: st.id }); }
        }
      }
    }
    if (lateNow) this.sat(-BASE.satDrain * lateNow * dt);
  }

  private judge(dt: number) {
    const s = this.s;
    if (this.free) return;
    if (this.guide) {
      if (s.won < 1 && s.stats.delivered >= GUIDE_TARGET) { s.won = 1; this.emit({ e: "star", n: 1 }); s.over = true; this.emit({ e: "over" }); }
      return;
    }
    if (s.satisfaction <= 0) {
      s.zeroFor += dt;
      if (s.zeroFor >= BASE.zeroGrace) { s.over = true; this.emit({ e: "over" }); }
    } else s.zeroFor = Math.max(0, s.zeroFor - dt * 0.5);
    if (s.mode === "campaign" && s.won < 3 && s.stats.delivered >= this.c.target[s.won]) {
      s.won++;
      this.emit({ e: "star", n: s.won });
      if (s.won >= 3) { s.over = true; this.emit({ e: "over" }); }
    }
  }

  // ───────────────────────── trains ─────────────────────────

  private gapBetween(): number { return 9 - 2.5 * this.s.perks.signals; }

  private moveTrains(dt: number) {
    const s = this.s;
    this.indexTrains();

    // Standing at a platform.
    for (const t of s.trains) {
      if (t.line < 0 || t.state !== "dwell") continue;
      t.dwell -= dt;
      if (t.dwell > 0) continue;
      const line = s.lines[t.line];
      if (line.stops.length < 2) { t.dwell = 1; continue; }
      const st = s.stations[line.stops[t.i]];
      if (this.serves(t.type, line, t.i)) this.board(t, st, line);
      this.aim(t, line);
    }

    // Waiting to enter a track: who goes first.
    const waiters = s.trains.filter((t) => t.line >= 0 && t.state === "wait");
    const prio = this.c.mods.freightPriority;
    // Freight may go first where that is the rule, but nobody is kept waiting for long.
    const rank = (t: Train) => (s.t - t.waitSince > 22 ? 0 : prio && t.type === "freight" ? 1 : 2);
    waiters.sort((a, b) => rank(a) - rank(b) || a.waitSince - b.waitSince || a.id - b.id);
    const wantBySeg = new Map<number, Train[]>();
    for (const t of waiters) { const l = wantBySeg.get(t.seg); if (l) l.push(t); else wantBySeg.set(t.seg, [t]); }
    for (const t of waiters) {
      const seg = this.segById.get(t.seg);
      if (!seg) { t.state = "dwell"; t.dwell = 0.2; continue; }
      if (!this.mayEnter(t, seg, wantBySeg.get(t.seg)!)) {
        if (s.t - t.waitSince > 6 && Math.floor((s.t - t.waitSince) / 6) !== Math.floor((s.t - dt - t.waitSince) / 6)) this.emit({ e: "blocked", train: t.id });
        continue;
      }
      t.state = "run"; t.pos = 0; t.stuck = 0;
      const l = this.onSeg.get(seg.id); if (l) l.push(t); else this.onSeg.set(seg.id, [t]);
      const line = s.lines[t.line];
      if (this.serves(t.type, line, t.i)) this.emit({ e: "depart", line: t.line, station: t.from, type: t.type });
    }

    // Running.
    const gap = this.gapBetween();
    for (const t of s.trains) {
      if (t.line < 0 || t.state !== "run") continue;
      const seg = this.segById.get(t.seg);
      if (!seg) { this.strand(t); continue; }
      const path = this.paths.get(seg.id)!;
      const line = s.lines[t.line];
      const vmax = this.speedOn(t.type, seg);
      // Trains that call at the next station brake for it; those that run through keep their speed.
      const nextI = line.stops.indexOf(t.to);
      const stops = nextI < 0 || this.serves(t.type, line, nextI);
      let v = Math.min(vmax, t.speed + 30 * dt);
      // On a ferry the train rolls aboard and crosses slowly.
      if (seg.ferry) for (const [a, b, k] of path.runs) {
        if (k !== 1) continue;
        const [w0, w1] = t.from === seg.a ? [a, b] : [path.len - b, path.len - a];
        if (t.pos >= w0 - 2 && t.pos <= w1) v = Math.min(v, FERRY.speed);
        else if (t.pos < w0) v = Math.min(v, Math.sqrt(2 * 34 * (w0 - 2 - t.pos)) + FERRY.speed);
      }
      const left = path.len - t.pos;
      if (stops) v = Math.min(v, Math.sqrt(2 * 34 * Math.max(0, left)) + 7);
      let limit = path.len;
      // The train ahead.
      for (const o of this.onSeg.get(seg.id) ?? []) {
        if (o === t || o.from !== t.from || o.pos < t.pos || (o.pos === t.pos && o.id > t.id)) continue;
        limit = Math.min(limit, o.pos - this.trainLen(o) - gap);
      }
      // Crossings.
      const mine = this.trainLen(t);
      for (const cr of this.crossBySeg.get(seg.id) ?? []) {
        if (s.flyovers[cr.key] != null) continue;
        const along = cr.s1 === seg.id ? cr.d1 : cr.d2;
        const d = t.from === seg.a ? along : path.len - along;
        const holder = s.locks[cr.key];
        if (holder === t.id) {
          if (t.pos - mine > d + 6) delete s.locks[cr.key];
          continue;
        }
        if (t.pos > d - 7) continue; // already past the entry (the lock was freed or never taken)
        if (t.pos + v * dt >= d - 7) {
          if (holder == null || t.stuck > 16) s.locks[cr.key] = t.id;
          else limit = Math.min(limit, d - 7.05);
        }
      }
      let pos = t.pos + v * dt;
      if (pos > limit) { pos = Math.max(t.pos, limit); v = 0; t.stuck += dt; } else t.stuck = 0;
      t.pos = pos; t.speed = v;
      if (t.pos >= path.len - 0.01) this.arrive(t, line);
    }
  }

  private indexTrains() {
    this.onSeg.clear();
    for (const t of this.s.trains) if (t.line >= 0 && t.state === "run") { const l = this.onSeg.get(t.seg); if (l) l.push(t); else this.onSeg.set(t.seg, [t]); }
  }

  private mayEnter(t: Train, seg: Segment, want: Train[]): boolean {
    const on = this.onSeg.get(seg.id) ?? [];
    const gap = this.gapBetween();
    let same = 0;
    for (const o of on) {
      if (o.from === t.from) { same++; if (o.pos - this.trainLen(o) < gap) return false; }
      else if (!seg.double) return false;
    }
    if (!seg.double && same && want.some((w) => w.from !== t.from)) return false;
    return true;
  }

  /** Point the train at its next station. */
  private aim(t: Train, line: Line) {
    const nx = this.after(line, t.i, t.dir);
    const from = line.stops[t.i], to = line.stops[nx.i];
    const seg = this.segByKey.get(key(from, to));
    if (!seg) { t.state = "dwell"; t.dwell = 1; t.speed = 0; return; }
    t.dir = nx.dir; t.from = from; t.to = to; t.seg = seg.id; t.state = "wait"; t.waitSince = this.s.t;
  }

  private arrive(t: Train, line: Line) {
    const s = this.s;
    for (const k of Object.keys(s.locks)) if (s.locks[k] === t.id) delete s.locks[k];
    if (this.segById.get(t.seg)?.ferry) s.stats.ferries++;
    const i = line.stops.indexOf(t.to);
    if (i < 0) { this.strand(t); return; }
    // On a loop the first stop is also the last: keep going round.
    t.i = this.isLoop(line) && i === line.stops.length - 1 ? 0 : i;
    const st = s.stations[t.to];
    if (this.serves(t.type, line, t.i)) {
      const moved = this.alight(t, st, line) + this.board(t, st, line);
      t.state = "dwell";
      t.speed = 0;
      t.dwell = (TRAINS[t.type].dwell + 0.26 * t.wagons + 0.06 * moved) * (1 - 0.2 * s.perks.doors);
      this.emit({ e: "arrive", line: t.line, station: st.id, n: moved, type: t.type });
    } else this.aim(t, line);
  }

  /** A train whose track vanished under it: back to the nearest stop of its line. */
  private strand(t: Train) {
    const s = this.s, line = s.lines[t.line];
    if (!line || line.stops.length < 2) { this.toDepot(t); return; }
    let i = line.stops.indexOf(t.to);
    if (i < 0) i = line.stops.indexOf(t.from);
    if (i < 0) i = 0;
    if (this.isLoop(line) && i === line.stops.length - 1) i = 0;
    t.i = i; t.state = "dwell"; t.dwell = 0.6; t.speed = 0; t.pos = 0; t.from = t.to = line.stops[i];
  }

  private alight(t: Train, st: Station, line: Line): number {
    const s = this.s;
    let moved = 0;
    if (t.type === "freight") {
      if (t.crates && this.takesCrates(st)) {
        const o = s.stations[t.crateFrom] ?? st;
        const far = Math.hypot(o.x - st.x, o.y - st.y);
        const pay = Math.round(t.crates * (BASE.crate + far * 0.03) * this.c.mods.freightPay * (s.twist === "freight-boom" ? 2 : 1) * (this.harvest ? 2 : 1));
        this.gain(pay); s.stats.crates += t.crates; moved += t.crates; t.crates = 0;
        this.emit({ e: "cargo", station: st.id, pay });
      }
      return moved;
    }
    const nx = this.nextServed(t.type, line, t.i, t.dir);
    const here = st.id, next = line.stops[nx.i];
    const keep: Passenger[] = [];
    for (const p of t.pax) {
      if (p.dest === st.kind) { this.deliver(p, st); moved++; continue; }
      const d = this.dist[p.dest];
      if (d[next] < d[here] - 1e-6) { keep.push(p); continue; }
      if (this.c.mods.transferFresh) p.wait = Math.min(p.wait, p.patience * 0.15);
      st.waiting.push(p); moved++;
    }
    t.pax = keep;
    return moved;
  }

  private board(t: Train, st: Station, line: Line): number {
    const s = this.s;
    let moved = 0;
    if (t.type === "freight") {
      if (st.kind === "cargo" && st.crates > 0) {
        const n = Math.min(st.crates, this.capacity(t) - t.crates);
        if (n > 0) { st.crates -= n; t.crates += n; t.crateFrom = st.id; moved += n; }
      }
      return moved;
    }
    const cap = this.capacity(t);
    if (t.pax.length >= cap || !st.waiting.length) return 0;
    const nx = this.nextServed(t.type, line, t.i, t.dir);
    const next = line.stops[nx.i];
    if (next === st.id) return 0;
    const stay: Passenger[] = [];
    // Those who have waited longest board first.
    const order = st.waiting.slice().sort((a, b) => b.wait / b.patience - a.wait / a.patience);
    for (const p of order) {
      const d = this.dist[p.dest];
      const here = d[st.id], there = d[next];
      if (t.pax.length < cap && here < INF && there < here - 1e-6 && there + nx.time <= here * 1.35 + 8) { t.pax.push(p); moved++; }
      else stay.push(p);
    }
    st.waiting = stay;
    return moved;
  }

  private deliver(p: Passenger, st: Station) {
    const s = this.s, m = this.c.mods;
    s.stats.delivered++; s.stats.dayDelivered++;
    if (st.kind === "peak") s.stats.peaks++;
    let fare = BASE.fare * m.fare * (1 + 0.1 * s.perks.fares) * (s.twist === "tight-budget" ? 0.75 : 1);
    if (m.distanceFare) { const o = s.stations[p.from]; fare *= 0.45 + Math.hypot(o.x - st.x, o.y - st.y) / 230; }
    if (m.resortSummer > 1 && st.kind === "resort" && this.season === "summer") fare *= 2;
    if (p.late) fare *= 0.5;
    else { s.stats.onTime++; s.stats.dayOnTime++; this.sat(BASE.satGain); }
    this.gain(fare);
  }

  // ───────────────────────── what the player does ─────────────────────────

  /** The better of the two corners for a new track from a to b. `also` are tracks about to be built with it. */
  private chooseOpt(a: number, b: number, also: { a: number; b: number; path: Path }[] = []): 0 | 1 {
    const s = this.s, A = s.stations[a], B = s.stations[b];
    let best: 0 | 1 = 0, bestScore = Infinity;
    const others = [...s.segments.map((seg) => ({ a: seg.a, b: seg.b, path: this.paths.get(seg.id)! })), ...also];
    for (const opt of [0, 1] as const) {
      const p = makePath(this.g, A.x, A.y, B.x, B.y, opt);
      let score = p.water * COST.bridge + p.mountain * COST.tunnel * 0.6 + p.len * 0.02;
      for (const st of s.stations) {
        if (!st.open || st.id === a || st.id === b) continue;
        if (nearestOn(p, st.x, st.y).dist < 13) score += 120;
      }
      for (const o of others) {
        const shared = o.a === a || o.a === b || o.b === a || o.b === b;
        score += overlap(p, o.path) * 3;
        if (!shared) score += crossingsOf(p, o.path).length * 30;
      }
      if (score < bestScore - 0.01) { bestScore = score; best = opt; }
    }
    return best;
  }

  /**
   * What changing a line to these stops would cost, and whether it is allowed.
   * The plan says exactly which tracks would be laid and which tunnels dug, so building it costs what it says.
   */
  planLine(lineId: number, stops: number[], tunnel = false): Plan {
    const s = this.s, line = s.lines[lineId];
    if (!line) return { ok: false, why: "No such line." };
    const loop = stops.length > 3 && stops[0] === stops[stops.length - 1];
    const seen = new Set<number>();
    for (let i = 0; i < stops.length; i++) {
      const st = s.stations[stops[i]];
      if (!st || !st.open) return { ok: false, why: "That station is not open yet." };
      if (i > 0 && stops[i] === stops[i - 1]) return { ok: false, why: "" };
      if (seen.has(stops[i]) && !(loop && i === stops.length - 1)) return { ok: false, why: "A line calls at each station once." };
      seen.add(stops[i]);
    }
    if (stops.length === 1) return { ok: false, why: "A line needs two stations." };
    const heavy = s.trains.some((t) => t.line === lineId && t.type !== "railcar");
    const m = this.c.mods, round5 = (n: number) => Math.round(n / 5) * 5;
    const lay: Plan["lay"] = [], dig: string[] = [];
    let cost = 0, needTunnel = false, vouchers = s.vouchers.tunnel;
    for (let i = 0; i + 1 < stops.length; i++) {
      const k = key(stops[i], stops[i + 1]);
      const seg = this.segByKey.get(k);
      let path: Path, isTunnel = false;
      const planned = lay.find((x) => key(x.a, x.b) === k);
      if (seg) { path = this.paths.get(seg.id)!; isTunnel = seg.tunnel; }
      else if (planned) { path = planned.path; isTunnel = dig.includes(k); }
      else {
        const a = Math.min(stops[i], stops[i + 1]), b = Math.max(stops[i], stops[i + 1]);
        const A = s.stations[a], B = s.stations[b];
        const opt = this.chooseOpt(a, b, lay);
        path = makePath(this.g, A.x, A.y, B.x, B.y, opt);
        const ferry = path.water > 0 && m.ferries;
        const bridge = path.water > 0 && !this.free ? round5(path.water * COST.bridge * m.bridgeCost * (ferry ? FERRY.cost : 1)) : 0;
        lay.push({ a, b, opt, path, bridge, ferry });
        cost += bridge;
      }
      if (path.mountain > 0 && !isTunnel && heavy && !dig.includes(k)) {
        needTunnel = true;
        if (tunnel) {
          if (s.twist === "no-tunnels") return { ok: false, why: "No tunnels today.", needTunnel };
          if (path.volcano > 0) return { ok: false, why: "No tunnel goes through a volcano. Go round it, or run mountain railcars.", needTunnel };
          dig.push(k);
          if (this.free) continue;
          if (vouchers > 0) vouchers--;
          else cost += round5(path.mountain * COST.tunnel * m.tunnelCost);
        }
      }
    }
    if (needTunnel && !tunnel) return { ok: false, why: "Steep track: only mountain railcars climb it. Build a tunnel for other trains.", needTunnel, cost };
    if (cost > s.money && !this.free) return { ok: false, why: `Not enough money (needs ${cost}).`, cost, needTunnel };
    return { ok: true, cost, needTunnel, created: lay.length, lay, dig };
  }

  setLine(lineId: number, stops: number[], tunnel = false): Plan {
    const plan = this.planLine(lineId, stops, tunnel);
    if (!plan.ok) return plan;
    const s = this.s, line = s.lines[lineId];
    for (const n of plan.lay!) {
      const seg: Segment = { id: s.nextId++, a: n.a, b: n.b, opt: n.opt, double: false, tunnel: false, paidBridge: n.bridge, paidDouble: 0, paidTunnel: 0 };
      if (n.ferry) seg.ferry = true;
      s.segments.push(seg);
      this.paths.set(seg.id, n.path); this.segByKey.set(key(n.a, n.b), seg); this.segById.set(seg.id, seg);
      if (n.path.water > 0) { this.pay(n.bridge); if (!n.ferry) s.stats.bridges++; }
    }
    for (const k of plan.dig!) this.buyTunnel(this.segByKey.get(k)!);
    line.stops = stops.slice();
    s.stats.longestLine = Math.max(s.stats.longestLine, new Set(stops).size);
    this.tidy();
    this.rebuild();
    this.refit(line);
    this.route();
    return { ok: true, cost: plan.cost, needTunnel: plan.needTunnel, created: plan.created };
  }

  private buyTunnel(seg: Segment) {
    const s = this.s;
    let cost = this.price("tunnel", seg);
    if (s.vouchers.tunnel > 0 && cost > 0) { s.vouchers.tunnel--; cost = 0; }
    this.pay(cost); seg.paidTunnel = cost; seg.tunnel = true; s.stats.tunnels++;
  }

  /** Plain track that no line uses disappears. Track with a bridge, a tunnel or a second track stays. */
  private tidy() {
    const s = this.s;
    const used = new Set<string>();
    for (const line of s.lines) for (let i = 0; i + 1 < line.stops.length; i++) used.add(key(line.stops[i], line.stops[i + 1]));
    s.segments = s.segments.filter((seg) => used.has(key(seg.a, seg.b)) || seg.double || seg.tunnel || seg.paidBridge > 0);
  }

  segUsed(seg: Segment): boolean {
    return this.s.lines.some((line) => line.stops.some((st, i) => i > 0 && key(st, line.stops[i - 1]) === key(seg.a, seg.b)));
  }

  /** The station a train is at, or is running to. */
  private stationOf(t: Train): number { return t.state === "wait" ? t.from : t.to; }

  /** Puts a traveller on a platform. Someone who is already where they wanted to go has arrived. */
  private setDown(p: Passenger, st: Station) {
    if (p.dest === st.kind) this.deliver(p, st);
    else st.waiting.push(p);
  }

  /** After a line changed: put its trains back on it. */
  private refit(line: Line) {
    const s = this.s;
    for (const t of s.trains.slice()) {
      if (t.line !== line.id) continue;
      if (line.stops.length < 2) { this.toDepot(t); continue; }
      const n = line.stops.length, loop = this.isLoop(line);
      if (t.state === "run" && this.segById.has(t.seg)) {
        // Still on a piece of the line: carry on.
        const iFrom = line.stops.indexOf(t.from), iTo = line.stops.indexOf(t.to);
        const next = (a: number, b: number) => Math.abs(a - b) === 1 || (loop && Math.abs(a - b) === n - 2);
        if (iFrom >= 0 && iTo >= 0 && next(iFrom, iTo)) {
          t.i = iFrom;
          t.dir = (iTo - iFrom === 1 || (loop && iFrom - iTo === n - 2) ? 1 : -1) as 1 | -1;
          continue;
        }
      }
      const at = this.stationOf(t);
      let i = line.stops.indexOf(at);
      const moved = i < 0;
      if (moved) {
        // Its station left the line: the nearest stop of the new route.
        const ref = s.stations[at] ?? s.stations[line.stops[0]];
        let best = INF; i = 0;
        line.stops.forEach((id, j) => { const st = s.stations[id]; const d = Math.hypot(st.x - ref.x, st.y - ref.y); if (d < best) { best = d; i = j; } });
      }
      if (loop && i === n - 1) i = 0;
      for (const k of Object.keys(s.locks)) if (s.locks[k] === t.id) delete s.locks[k];
      const was = t.state;
      t.i = i; t.from = line.stops[i]; t.to = line.stops[i]; t.speed = 0; t.pos = 0;
      if (was === "dwell" && !moved) continue; // it stays where it stands
      t.state = "dwell"; t.dwell = 0.5;
    }
  }

  private toDepot(t: Train) {
    const s = this.s;
    const drop = s.stations[this.stationOf(t)] ?? s.stations.find((x) => x.open)!;
    for (const p of t.pax) this.setDown(p, drop);
    // Crates go back to the yard they came from.
    const yard = s.stations[t.crateFrom];
    if (t.crates && yard && yard.kind === "cargo") yard.crates = Math.min(14, yard.crates + t.crates);
    for (const k of Object.keys(s.locks)) if (s.locks[k] === t.id) delete s.locks[k];
    s.depot[t.type]++; s.depotWagons += t.wagons; s.returned++;
    s.trains = s.trains.filter((x) => x !== t);
  }

  buyLine(): Result {
    const s = this.s;
    if (s.ownedLines >= MAX_LINES) return { ok: false, why: "Eight lines is the limit." };
    if (s.twist === "two-lines") return { ok: false, why: "No more lines today." };
    const cost = this.price("line");
    if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
    this.pay(cost);
    this.addLine();
    return { ok: true, cost };
  }

  /** Can this kind of train run on this line right now? */
  trainFits(lineId: number, type: TrainType): Result {
    const s = this.s, line = s.lines[lineId];
    if (!line || line.stops.length < 2) return { ok: false, why: "Draw the line first." };
    if (!s.unlocked[type]) return { ok: false, why: "Not available yet." };
    if (type !== "railcar" && this.lineSteep(line)) return { ok: false, why: "Steep track on this line: railcars only, or build a tunnel." };
    return { ok: true };
  }

  addTrain(lineId: number, type: TrainType): Result {
    const s = this.s, line = s.lines[lineId];
    const fit = this.trainFits(lineId, type);
    if (!fit.ok) return fit;
    let cost = 0;
    if (s.depot[type] > 0) s.depot[type]--;
    else {
      cost = this.price(type);
      if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
      this.pay(cost);
    }
    // Start it where it is furthest from the other trains of the line.
    const others = s.trains.filter((t) => t.line === lineId).map((t) => (t.state === "run" ? line.stops.indexOf(t.to) : t.i));
    const last = this.isLoop(line) ? line.stops.length - 1 : line.stops.length;
    let bestI = 0, bestD = -1;
    for (let i = 0; i < last; i++) {
      if (!this.serves(type, line, i)) continue;
      let d = 99;
      for (const o of others) d = Math.min(d, Math.abs(o - i));
      if (d > bestD) { bestD = d; bestI = i; }
    }
    const st = line.stops[bestI];
    s.trains.push({
      id: s.nextId++, type, line: lineId, wagons: 0, i: bestI, dir: bestI >= last - 1 && last > 1 ? -1 : 1, state: "dwell",
      seg: -1, from: st, to: st, pos: 0, speed: 0, dwell: 0.4, waitSince: 0, stuck: 0, pax: [], crates: 0, crateFrom: st,
    });
    if (cost === 0 && s.returned > 0 && !this.free) s.returned--;
    else s.stats.trainsPlaced++;
    if (type !== "regio") s.stats.onlyRegio = false;
    this.route();
    return { ok: true, cost };
  }

  removeTrain(id: number): Result {
    const t = this.s.trains.find((x) => x.id === id);
    if (!t) return { ok: false };
    this.toDepot(t);
    this.route();
    return { ok: true };
  }

  addWagon(id: number): Result {
    const s = this.s, t = s.trains.find((x) => x.id === id);
    if (!t) return { ok: false };
    if (t.wagons >= this.maxWagons(t.type)) return { ok: false, why: "This train is at full length." };
    let cost = 0;
    if (s.depotWagons > 0) s.depotWagons--;
    else {
      cost = this.price("wagon");
      if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
      this.pay(cost);
    }
    t.wagons++;
    return { ok: true, cost };
  }

  removeWagon(id: number): Result {
    const s = this.s, t = s.trains.find((x) => x.id === id);
    if (!t || t.wagons < 1) return { ok: false };
    t.wagons--; s.depotWagons++;
    const cap = this.capacity(t);
    if (t.pax.length > cap) {
      const st = s.stations[this.stationOf(t)];
      for (const p of t.pax.splice(cap)) this.setDown(p, st);
    }
    t.crates = Math.min(t.crates, cap);
    return { ok: true };
  }

  upgrade(segId: number, what: "double" | "tunnel" | "bridge"): Result {
    const s = this.s, seg = this.segById.get(segId);
    if (!seg) return { ok: false };
    if (what === "double") {
      if (seg.double) return { ok: false };
      if (s.twist === "single-track") return { ok: false, why: "No double track today." };
      let cost = this.price("double", seg);
      const voucher = s.vouchers.double > 0 && cost > 0;
      if (voucher) cost = 0;
      if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
      if (voucher) s.vouchers.double--;
      this.pay(cost); seg.double = true; seg.paidDouble = cost;
      this.route();
      return { ok: true, cost };
    }
    if (what === "bridge") {
      // A ferry replaced by a bridge: trains cross at full speed.
      if (!seg.ferry) return { ok: false };
      const cost = this.price("bridge", seg);
      if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
      this.pay(cost); seg.paidBridge += cost; delete seg.ferry; s.stats.bridges++;
      this.route();
      return { ok: true, cost };
    }
    if (seg.tunnel || this.paths.get(seg.id)!.mountain <= 0) return { ok: false };
    if (s.twist === "no-tunnels") return { ok: false, why: "No tunnels today." };
    if (this.paths.get(seg.id)!.volcano > 0) return { ok: false, why: "No tunnel goes through a volcano." };
    const cost = s.vouchers.tunnel > 0 ? 0 : this.price("tunnel", seg);
    if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
    this.buyTunnel(seg);
    this.route();
    return { ok: true, cost };
  }

  /** Take out a second track, or a whole unused track. Half the price comes back. */
  demolish(segId: number, what: "double" | "track"): Result {
    const s = this.s, seg = this.segById.get(segId);
    if (!seg) return { ok: false };
    if (what === "double") {
      if (!seg.double) return { ok: false };
      if ((this.onSeg.get(seg.id) ?? []).length > 1) return { ok: false, why: "Trains are on it." };
      seg.double = false; this.gain(seg.paidDouble * COST.refund, false); seg.paidDouble = 0;
      this.route();
      return { ok: true };
    }
    if (this.segUsed(seg)) return { ok: false, why: "A line still uses this track." };
    this.gain((seg.paidBridge + seg.paidDouble + seg.paidTunnel) * COST.refund, false);
    s.segments = s.segments.filter((x) => x !== seg);
    this.rebuild();
    return { ok: true };
  }

  flyover(k: string): Result {
    const s = this.s;
    if (!this.crossings.some((c) => c.key === k) || s.flyovers[k] != null) return { ok: false };
    let cost = this.price("flyover");
    const voucher = s.vouchers.flyover > 0 && cost > 0;
    if (voucher) cost = 0;
    if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
    if (voucher) s.vouchers.flyover--;
    this.pay(cost); s.flyovers[k] = cost; delete s.locks[k];
    return { ok: true, cost };
  }

  removeFlyover(k: string): Result {
    const s = this.s;
    if (s.flyovers[k] == null) return { ok: false };
    this.gain(s.flyovers[k] * COST.refund, false);
    delete s.flyovers[k];
    return { ok: true };
  }

  makeHub(id: number): Result {
    const s = this.s, st = s.stations[id];
    if (!st || !st.open || st.kind === "cargo" || this.isHub(st)) return { ok: false };
    let cost = this.price("hub");
    const voucher = s.vouchers.hub > 0 && cost > 0;
    if (voucher) cost = 0;
    if (cost > s.money) return { ok: false, why: `Not enough money (needs ${cost}).` };
    if (voucher) s.vouchers.hub--;
    this.pay(cost); st.built = true;
    this.route();
    return { ok: true, cost };
  }

  /**
   * Where a train is on the map and which way it points. `back` is how far behind its nose.
   * `seg` is the track it is on and `f` says whether it points along that track (1) or against it (-1).
   */
  trainAt(t: Train, back = 0): { x: number; y: number; a: number; seg: number; f: 1 | -1 } | null {
    const s = this.s;
    if (t.line < 0) return null;
    if (t.state === "run") {
      const seg = this.segById.get(t.seg), path = seg && this.paths.get(seg.id);
      if (!seg || !path) return null;
      const d = Math.max(0, t.pos - back);
      if (t.from === seg.a) return { ...pointAt(path, d), seg: seg.id, f: 1 };
      const p = pointAt(path, path.len - d);
      return { x: p.x, y: p.y, a: p.a + Math.PI, seg: seg.id, f: -1 };
    }
    // Standing at a platform: its nose is in the station, the rest stands back along the track it came on.
    const line = s.lines[t.line];
    const st = s.stations[line?.stops[t.i] ?? t.from];
    if (!st) return null;
    if (!line || line.stops.length < 2) return { x: st.x, y: st.y, a: 0, seg: -1, f: 1 };
    const pv = this.after(line, t.i, -t.dir as 1 | -1);
    const seg = this.segByKey.get(key(line.stops[t.i], line.stops[pv.i]));
    const path = seg && this.paths.get(seg.id);
    if (!seg || !path) return { x: st.x, y: st.y, a: 0, seg: -1, f: 1 };
    const atStart = line.stops[t.i] === seg.a;
    const d = Math.min(back, path.len);
    const q = pointAt(path, atStart ? d : path.len - d);
    return { x: q.x, y: q.y, a: atStart ? q.a + Math.PI : q.a, seg: seg.id, f: atStart ? -1 : 1 };
  }

  /** The station with the most late travellers (to point the player at it). */
  worstStation(): Station | null {
    let best: Station | null = null, n = 0;
    for (const st of this.s.stations) {
      if (!st.open) continue;
      const late = st.waiting.reduce((a, p) => a + (p.late ? 1 : p.wait / p.patience > 0.7 ? 0.4 : 0), 0);
      if (late > n) { n = late; best = st; }
    }
    return best;
  }

  snapshot(): State { return JSON.parse(JSON.stringify(this.s)); }
}
