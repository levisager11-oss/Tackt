// Recording mode: ?record=1&scene=<n>&seed=<number> shows one scene of Tackt playing by itself, for the
// daily promo videos of toki-clips (its RECORDING.md is the contract). A computer player plays the
// round; new lines are drawn through the real screen, with a finger dragging from station to station.
// main.ts only loads this file with that parameter, so normal players never get it.
import { Bot } from "./sim/bot";
import { Game } from "./sim/game";
import { STEP } from "./sim/rules";
import type { MapData, SimEvent, Station } from "./sim/types";
import { getProfile } from "./store";
import { Play } from "./ui/play";

const SCENES = [
  { id: 0, name: "first-lines", about: "A fresh country map with three stations: lines are drawn from station to station by a finger, the first trains leave, and every few moments a new station opens and gets connected." },
  { id: 1, name: "rush-hour", about: "A grown network just as the morning rush begins: travellers pile up at the stations, trains fill, and new lines and trains keep being added." },
  { id: 2, name: "big-network", about: "A big free-build network: hub stations, double track on every line and plenty of trains running on it, with new stations still being connected." },
  { id: 3, name: "mountain-lines", about: "A grown network in winter: mountain railcars climb to the peaks, tunnels cut through the ranges and the crowds head for the slopes." },
];

interface Moment { t: number; kind: string; text: string }

const rec = {
  ready: false,
  canvas: null as HTMLCanvasElement | null,
  scene: SCENES[0],
  scenes: SCENES,
  moments: [] as Moment[],
  stats: {} as Record<string, number | string>,
};

/** The same seed, the same video. */
function seeded(n: number): () => number {
  let a = (n * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const d2 = (a: Station, b: Station) => Math.hypot(a.x - b.x, a.y - b.y);

// ----- the finger -----

/** A finger that drags across the real screen, from station to station. */
class Hands {
  private ids: number[] = [];
  private at = 0;
  private x = 0;
  private y = 0;
  private hold = 0;
  private down = false;
  busy = false;
  constructor(private play: Play, private rnd: () => number, private after: () => void) {}

  private get r() { return (this.play as unknown as { r: { sx(x: number): number; sy(y: number): number } }).r; }
  private get canvas() { return (this.play as unknown as { canvas: HTMLCanvasElement }).canvas; }
  private spot(id: number) { const st = this.play.g.s.stations[id]; return { x: this.r.sx(st.x), y: this.r.sy(st.y) }; }

  private send(type: "pointerdown" | "pointermove" | "pointerup") {
    this.canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 5, pointerType: "touch", isPrimary: true,
      button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: this.x, clientY: this.y,
    }));
  }

  /** Drag over these stations in turn; `sel` is the line a drag from its end carries on. */
  drag(ids: number[], sel: number) {
    this.ids = ids; this.at = 0; this.hold = 3; this.down = false; this.busy = true;
    (this.play as unknown as { look: { selLine: number } }).look.selLine = sel;
    const p = this.spot(ids[0]);
    this.x = p.x; this.y = p.y;
  }

  tick() {
    if (!this.busy) return;
    if (!this.down) {
      if (this.hold-- > 0) { const p = this.spot(this.ids[0]); this.x = p.x; this.y = p.y; return; }
      this.send("pointerdown"); this.down = true; this.at = 1; this.hold = 0; return;
    }
    if (this.hold > 0) { this.hold--; return; }
    if (this.at >= this.ids.length) {
      this.send("pointerup"); this.busy = false; this.down = false;
      (this.play as unknown as { look: { selLine: number } }).look.selLine = -1;
      this.after();
      return;
    }
    const to = this.spot(this.ids[this.at]);
    const dx = to.x - this.x, dy = to.y - this.y, dist = Math.hypot(dx, dy);
    const v = 15 + this.rnd() * 5;
    if (dist <= v) { this.x = to.x; this.y = to.y; this.send("pointermove"); this.at++; this.hold = 4; return; }
    this.x += dx / dist * v; this.y += dy / dist * v;
    this.send("pointermove");
  }
}

// ----- the computer player, with a finger of its own -----

class HandBot extends Bot {
  hands!: Hands;
  note: (kind: string, text: string) => void = () => {};
  constructor(g: Game, private rnd: () => number) { super(g, 1); }

  private canDo(line: number, stops: number[]): boolean {
    const p = this.g.planLine(line, stops);
    if (p.ok) return true;
    return !!p.needTunnel && this.g.planLine(line, stops, true).ok;
  }

  protected override connect() {
    const g = this.g, s = g.s;
    if (this.hands.busy) return;
    const open = s.stations.filter((x) => x.open);
    const loose = open.filter((x) => !this.onLine(x.id).length && x.kind !== "cargo" && x.kind !== "peak");
    if (!loose.length) { super.connect(); return; }
    const st = loose[Math.floor(this.rnd() * loose.length)];
    const linked = open.filter((x) => x.id !== st.id && this.onLine(x.id).length);
    const free = s.lines.find((l) => l.stops.length === 0);
    if (!linked.length) {
      const other = open.filter((x) => x.id !== st.id).sort((a, b) => d2(a, st) - d2(b, st))[0];
      if (other && free && this.canDo(free.id, [st.id, other.id])) { this.hands.drag([st.id, other.id], free.id); return; }
      super.connect(); return;
    }
    // Carry the line whose end is nearest on to the new station, unless a line of its own is cheaper.
    let best: { line: number; stops: number[]; cost: number; from: number } | null = null;
    for (const line of s.lines) {
      if (line.stops.length < 2 || g.isLoop(line)) continue;
      if (s.trains.some((t) => t.line === line.id && (t.type === "freight" || t.type === "railcar"))) continue;
      const a = s.stations[line.stops[0]], b = s.stations[line.stops[line.stops.length - 1]];
      const opts: { stops: number[]; cost: number; from: number }[] = [
        { stops: [st.id, ...line.stops], cost: d2(a, st), from: a.id },
        { stops: [...line.stops, st.id], cost: d2(b, st), from: b.id },
      ];
      for (const o of opts) {
        const penalty = o.cost + line.stops.length * 14 + Math.max(0, line.stops.length - 6) * 60;
        if ((!best || penalty < best.cost) && this.canDo(line.id, o.stops)) best = { line: line.id, stops: o.stops, cost: penalty, from: o.from };
      }
    }
    const near = linked.sort((a, b) => d2(a, st) - d2(b, st))[0];
    const newCost = d2(near, st) + 60;
    if (free && (!best || newCost < best.cost) && this.canDo(free.id, [st.id, near.id])) { this.hands.drag([st.id, near.id], free.id); return; }
    if (best) { this.hands.drag([best.from, st.id], best.line); return; }
    super.connect();
  }
}

// ----- scenes -----

interface Setup {
  country: string;
  mode: "endless" | "free";
  /** Game seconds played before the camera starts, or 0 to start from the first stations. */
  grow: number;
  speed: number;
}

function setupFor(no: number, rnd: () => number): Setup {
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
  const day = (n: number, hour: number) => n * 120 + ((hour - 5) / 24) * 120;
  switch (no) {
    case 1: return { country: pick(["gb", "de", "it"]), mode: "endless", grow: day(3 + Math.floor(rnd() * 3), 6.3), speed: 2 };
    case 2: return { country: pick(["it", "gb", "de"]), mode: "free", grow: day(4 + Math.floor(rnd() * 2), 12), speed: 2 };
    case 3: return { country: pick(["it", "gb"]), mode: "endless", grow: day(9 + Math.floor(rnd() * 2), 9), speed: 2 };
    default: return { country: pick(["it", "gb", "de", "nl", "in"]), mode: "endless", grow: 0, speed: 2 };
  }
}

/** Makes the network of scene 2 something to look at: hubs, double track, fast trains. */
function showpiece(g: Game, rnd: () => number) {
  for (const st of g.s.stations) if (st.open && (st.kind === "capital" || st.kind === "city" || st.kind === "town") && !st.hub) g.makeHub(st.id);
  for (const line of g.s.lines) {
    if (line.stops.length < 2) continue;
    for (const seg of g.lineSegs.get(line.id) ?? []) g.upgrade(seg.id, "double");
    const hubs = line.stops.filter((id) => g.isHub(g.s.stations[id])).length;
    if (hubs >= 2 && !g.lineSteep(line)) {
      g.addTrain(line.id, "hsr");
      if (rnd() < 0.7) g.addTrain(line.id, "hsr");
    }
  }
}

export async function record(params: URLSearchParams, deps: { app: HTMLElement; loadMap: (id: string) => Promise<MapData> }) {
  const sceneNo = Math.max(0, Math.min(SCENES.length - 1, Number(params.get("scene")) || 0));
  const seed = Math.floor(Number(params.get("seed")) || 1);
  const rnd = seeded(seed);
  Math.random = seeded(seed ^ 0x5bd1e995);
  rec.scene = SCENES[sceneNo];
  (window as unknown as { __record: typeof rec }).__record = rec;

  const profile = getProfile();
  profile.settings.sound = false; profile.settings.music = false; profile.settings.dark = false;

  const set = setupFor(sceneNo, rnd);
  const map = await deps.loadMap(set.country);
  const simSeed = 1000 + Math.floor(rnd() * 1e6);
  const g = new Game(map, undefined, { mode: set.mode, difficulty: "normal", seed: simSeed });
  const bot = new HandBot(g, rnd);

  // Grown networks: the computer player plays the first days at once, before anything is filmed.
  const quick = new Bot(g, 1);
  while (!g.s.over && g.s.t < set.grow) { quick.act(); g.step(STEP); g.s.events.length = 0; }
  if (sceneNo === 2) showpiece(g, rnd);
  g.s.events.length = 0;

  let cur = g;
  let frames = 0, readyAt = 0, statsAt = 0;
  const moment = (kind: string, text: string) => { if (rec.ready) rec.moments.push({ t: +((performance.now() - readyAt) / 1000).toFixed(2), kind, text }); };
  bot.note = moment;

  const hooks = {
    frame: (p: Play) => {
      frames++;
      if (frames === 1) p.setSpeed(set.speed);
      if (frames === 3 && !rec.ready) { readyAt = performance.now(); rec.ready = true; }
      bot.hands.tick();
      if (!bot.hands.busy) bot.act();
      if (rec.ready && performance.now() - statsAt > 1000) {
        statsAt = performance.now();
        const s = p.g.s;
        rec.stats = {
          country: p.g.c.name, day: s.day + 1, travellers: s.stats.delivered,
          onTime: Math.round(p.g.punctuality() * 100), stations: s.stations.filter((x) => x.open).length,
          lines: s.lines.filter((l) => l.stops.length > 1).length, trains: s.trains.length,
        };
      }
    },
    offer: () => { bot.act(); },
    event: (e: SimEvent) => {
      const s = cur.s;
      if (e.e === "station") moment("station", `${s.stations[e.station].name} opens`);
      else if (e.e === "unlock") moment("unlock", `${e.type} trains in service`);
      else if (e.e === "season") moment("season", `${e.season} timetable`);
      else if (e.e === "day") moment("day", `day ${s.day + 1} begins`);
    },
  };

  const resume = set.grow > 0 ? { state: g.s, speed: 1 } : undefined;
  const play = new Play({
    map, mode: set.mode, difficulty: "normal", seed: simSeed, resume,
    onExit: () => {}, onAgain: () => {}, record: hooks,
  });
  // A fresh round: the play screen builds its own game; the bot must play that one.
  cur = play.g;
  (bot as unknown as { g: Game }).g = play.g;
  bot.hands = new Hands(play, rnd, () => moment("line", "a line is drawn"));
  deps.app.append(play.root);
  rec.canvas = (play as unknown as { canvas: HTMLCanvasElement }).canvas;
}
