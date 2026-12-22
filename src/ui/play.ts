// The screen a round is played on: the map, the bars, the sheets, and everything fingers and mice do.

import { ACHIEVEMENTS } from "../achievements";
import { sound } from "../audio/sound";
import { Renderer, type Look, type Preview } from "../render/renderer";
import { Game, type Plan } from "../sim/game";
import { nearestOn } from "../sim/geom";
import { networkOf } from "../sim/network";
import {
  BASE, COUNTRIES, DAILY_DAYS, DAY, DIFF, FIRST_TWELVE, GUIDE_TARGET, KIND_NAME, LINE_COLORS, LINE_NAMES, MAX_LINES, NEW_LANDS, STEP, TRAINS,
  cardById, countryById, twistById,
} from "../sim/rules";
import { PASSENGER_KINDS, TRAIN_TYPES, type Difficulty, type MapData, type Mode, type Result, type SimEvent, type State, type TrainType } from "../sim/types";
import { getProfile, recordDaily, recordEndless, saveProfile, saveRun, sendStars, today, totalStars, unlock, type NetInfo, type SavedRun } from "../store";
import { creations, sendEvent, shareError, shareState } from "../toki";
import { ICON, el, esc, kindIcon, num } from "./dom";
import { helpHtml } from "./help";
import { makePoster, makeThumb, sharePoster } from "./share";
import { Tutorial } from "./tutorial";

export interface PlayOpts {
  map: MapData; mode: Mode; difficulty: Difficulty; seed: number; twist?: string;
  resume?: SavedRun;
  /** A round built beforehand (a network opened from Toki). */
  game?: Game;
  /** The published network this round is a copy of. */
  net?: NetInfo;
  onExit: () => void;
  onAgain: () => void;
  /** After the guided first line: on to the first real country. */
  onNext?: () => void;
  /** Recording mode only (src/record.ts): the game plays itself for a promo video. */
  record?: RecordHooks;
}

export interface RecordHooks {
  /** Called at the start of every frame. */
  frame: (p: Play) => void;
  /** Called when the evening gifts are offered: the hook picks one. */
  offer: (p: Play) => void;
  event: (e: SimEvent) => void;
}

type Hit =
  | { t: "grip"; line: number; end: 0 | 1 }
  | { t: "station"; id: number }
  | { t: "cross"; key: string }
  | { t: "train"; id: number }
  | { t: "line"; line: number; seg: number; index: number }
  | { t: "seg"; seg: number };

type Drag =
  | { kind: "pan" }
  | { kind: "new" | "extend" | "insert"; line: number; end: 0 | 1; index: number; base: number[]; stops: number[]; tunnel: boolean };

type Panel = { t: "line"; line: number; seg: number } | { t: "station"; id: number } | { t: "cross"; key: string } | { t: "seg"; seg: number };

const SEASON_NAME = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };

export class Play {
  root = el("div", "play");
  private canvas = el("canvas");
  private r: Renderer;
  g: Game;
  speed = 0;
  private lastSpeed = 1;
  private look: Look;
  private auto = true;
  private undo: State[] = [];
  private panel: Panel | null = null;
  private panelEl: HTMLElement | null = null;
  private panelHtml = "";
  private panelBusy = false;
  private editLine = -1;
  private pointers = new Map<number, { x: number; y: number }>();
  private down: { x: number; y: number; hit: Hit | null; moved: boolean } | null = null;
  private drag: Drag | null = null;
  private pinch: { d: number; mx: number; my: number; z: number } | null = null;
  private acc = 0;
  private last = 0;
  private raf = 0;
  private time = 0;
  private ended = false;
  private modal: HTMLElement | null = null;
  private saveAt = 0;
  private achAt = 0;
  private tut: Tutorial;
  private hudCache: Record<string, string> = {};
  private topEl!: HTMLElement; private bottomEl!: HTMLElement; private toastsEl!: HTMLElement; private linesEl!: HTMLElement;
  private noteEl = el("div", "note"); private modeEl: HTMLElement | null = null;
  private linesHtml = "";
  private lastWarn = 0;
  private dead = false;
  /** How many stars the player had when the round began (to say which countries it opened). */
  private starsAtStart = 0;
  private ro: ResizeObserver;
  private net: NetInfo | undefined;
  private onKey = (e: KeyboardEvent) => this.key(e);
  private onHide = () => { if (document.hidden) { this.save(); sound.sleep(); } else sound.wake(); };

  constructor(private o: PlayOpts) {
    const p = getProfile();
    this.starsAtStart = totalStars(p);
    this.r = new Renderer(this.canvas);
    if (o.resume) {
      this.g = new Game(o.map, o.resume.state);
      this.g.s.events = [];
    } else if (o.game) {
      this.g = o.game;
      sendEvent("round-start");
    } else {
      this.g = new Game(o.map, undefined, { mode: o.mode, difficulty: o.difficulty, seed: o.seed, twist: o.twist });
      if (!o.record) sendEvent(o.mode === "guide" ? "guide-start" : "round-start");
    }
    this.net = o.net ?? o.resume?.net;
    this.look = { dark: p.settings.dark, time: 0, selLine: -1, selSeg: -1, selStation: -1, selTrain: -1, preview: null, rings: [], focus: false };
    this.root.append(this.canvas);
    this.build();
    sound.setCountry(this.g.c);
    sound.sound = p.settings.sound; sound.music = p.settings.music;
    this.tut = new Tutorial(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.root);
    window.addEventListener("keydown", this.onKey);
    document.addEventListener("visibilitychange", this.onHide);
    this.bind();
    requestAnimationFrame(() => {
      this.resize();
      if (o.resume?.cam) { this.r.cam = { x: o.resume.cam.x, y: o.resume.cam.y, z: o.resume.cam.z }; this.auto = o.resume.cam.auto; }
      else this.r.cam = this.fitCam();
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    });
    if (!o.resume && !o.record) this.intro();
    else if (this.g.s.offer) this.showCards();
    if (o.record) this.root.classList.add("recording");
  }

  get recording() { return !!this.o.record; }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKey);
    document.removeEventListener("visibilitychange", this.onHide);
    this.root.remove();
  }

  // ───────────────────────── the bars ─────────────────────────

  private build() {
    const g = this.g;
    this.topEl = el("div", "top");
    this.topEl.innerHTML = `
      <button class="icon" data-act="menu" aria-label="Menu">${ICON.menu}</button>
      <div class="hud">
        <svg class="clock" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.200" fill="var(--paper)" stroke="currentColor" stroke-width="2.200"/>
          <g stroke="currentColor" stroke-width="1.400">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => `<line x1="14" y1="3.600" x2="14" y2="${i % 3 ? 5 : 6.2}" transform="rotate(${i * 30} 14 14)"/>`).join("")}</g>
          <line id="hh" x1="14" y1="14" x2="14" y2="8" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>
          <line id="mh" x1="14" y1="14" x2="14" y2="5.200" stroke="currentColor" stroke-width="1.600" stroke-linecap="round"/>
          <circle cx="14" cy="14" r="1.500" fill="var(--red)"/></svg>
        <div class="day"><b id="h-day"></b><small id="h-sea"></small></div>
        <div class="cell grow"></div>
        <div class="cell" title="Satisfaction"><svg class="face" id="h-face" viewBox="0 0 20 20"></svg><div class="sat" id="h-satbar"><i id="h-sat"></i></div></div>
        <div class="cell" title="Travellers carried, and how many were on time">${ICON.people.replace("<svg", '<svg width="17" height="17"')}<span id="h-pax"></span><small id="h-ot"></small><span class="goal" id="h-goal"></span></div>
        <div class="cell" title="Money">${ICON.coin.replace("<svg", '<svg width="17" height="17"')}<span id="h-money"></span></div>
      </div>`;
    this.toastsEl = el("div", "toasts");
    this.bottomEl = el("div", "bottom");
    this.linesEl = el("div", "lines");
    const tools = el("div", "tools");
    tools.innerHTML = `
      <button class="icon" data-act="undo" id="b-undo" aria-label="Undo" title="Undo (while paused)">${ICON.undo}</button>
      <button class="icon" data-act="fit" aria-label="Show whole network" title="Show the whole network">${ICON.fit}</button>
      <div class="speed">
        <button data-act="speed" data-v="0" aria-label="Pause">${ICON.pause}</button>
        <button data-act="speed" data-v="1" aria-label="Play">${ICON.play}</button>
        <button data-act="speed" data-v="2" aria-label="Fast">${ICON.fast}</button>
        <button data-act="speed" data-v="4" aria-label="Faster">${ICON.faster}</button>
      </div>`;
    this.bottomEl.append(this.linesEl, tools);
    this.noteEl.style.display = "none";
    this.root.append(this.topEl, this.toastsEl, this.bottomEl, this.noteEl);
    this.root.classList.toggle("dark", this.look.dark);
    void g;
    this.root.addEventListener("click", (e) => this.click(e));
  }

  private set(id: string, text: string) {
    if (this.hudCache[id] === text) return;
    this.hudCache[id] = text;
    const e = this.root.querySelector("#" + id) as HTMLElement | null;
    if (e) e.textContent = text;
  }

  private hud() {
    const g = this.g, s = g.s;
    const h = g.hour, hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10;
    this.set("h-day", s.mode === "daily" ? `Day ${s.day + 1}/${DAILY_DAYS}` : `Day ${s.day + 1}`);
    const sea = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}<i> · ${SEASON_NAME[g.season]}</i>`;
    if (this.hudCache.sea !== sea) { this.hudCache.sea = sea; (this.root.querySelector("#h-sea") as HTMLElement).innerHTML = sea; }
    this.set("h-pax", num(s.stats.delivered));
    this.set("h-ot", s.stats.delivered ? Math.round(g.punctuality() * 100) + "%" : "");
    this.set("h-money", g.free ? "∞" : num(Math.floor(s.money)));
    if (s.mode === "campaign") this.set("h-goal", s.won >= 3 ? "★★★" : `/ ${num(g.c.target[s.won])} ${"★".repeat(s.won + 1)}`);
    if (s.mode === "guide") this.set("h-goal", `/ ${GUIDE_TARGET}`);
    const key = `${Math.round(h * 12)}`;
    if (this.hudCache.clock !== key) {
      this.hudCache.clock = key;
      (this.root.querySelector("#hh") as SVGElement)?.setAttribute("transform", `rotate(${(h % 12) * 30} 14 14)`);
      (this.root.querySelector("#mh") as SVGElement)?.setAttribute("transform", `rotate(${(h % 1) * 360} 14 14)`);
    }
    const rush = g.isRush() ? "1" : "";
    if (this.hudCache.rush !== rush) { this.hudCache.rush = rush; this.root.querySelector(".clock")?.classList.toggle("rush", !!rush); }
    const sat = Math.round(s.satisfaction), lvl = sat < 18 ? "bad" : sat < 38 ? "warn" : "";
    if (this.hudCache.sat !== sat + lvl) {
      this.hudCache.sat = sat + lvl;
      (this.root.querySelector("#h-sat") as HTMLElement).style.width = sat + "%";
      (this.root.querySelector("#h-satbar") as HTMLElement).className = "sat " + lvl;
      const mouth = lvl === "bad" ? "M6.500 14c1-1.600 6-1.600 7 0" : lvl === "warn" ? "M6.500 13.200h7" : "M6.500 12c1 2 6 2 7 0";
      (this.root.querySelector("#h-face") as SVGElement).innerHTML = `<circle cx="10" cy="10" r="8.500" fill="none" stroke="${lvl === "bad" ? "var(--red)" : "currentColor"}" stroke-width="2"/><circle cx="7.200" cy="8" r="1.100" fill="currentColor"/><circle cx="12.800" cy="8" r="1.100" fill="currentColor"/><path d="${mouth}" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>`;
    }
    // Lines and depot.
    let html = "";
    for (const line of s.lines) {
      const n = s.trains.filter((t) => t.line === line.id).length;
      const empty = line.stops.length < 2;
      html += `<button class="chipl${empty ? " empty" : ""}${!empty && !n ? " idle" : ""}${this.look.selLine === line.id ? " sel" : ""}" style="${empty ? `color:${LINE_COLORS[line.color]}` : `background:${LINE_COLORS[line.color]}`}" data-act="line" data-id="${line.id}" aria-label="${LINE_NAMES[line.color]} line">${empty ? "" : n}</button>`;
    }
    if (s.ownedLines < MAX_LINES && s.twist !== "two-lines") html += `<button class="chipl buy" data-act="buyline" aria-label="Buy a line">+ ${g.free ? "line" : g.price("line")}</button>`;
    const dep = TRAIN_TYPES.filter((t) => s.depot[t] > 0).map((t) => `${s.depot[t]} ${t === "hsr" ? "High-speed" : t === "railcar" ? "Railcar" : TRAINS[t].name}`);
    if (s.depotWagons) dep.push(`${s.depotWagons} ${s.depotWagons === 1 ? "wagon" : "wagons"}`);
    if (dep.length) html += `<span class="depot" title="In the depot, free to place">Depot: ${dep.join(", ")}</span>`;
    if (html !== this.linesHtml) { this.linesHtml = html; this.linesEl.innerHTML = html; }
    const undoBtn = this.root.querySelector("#b-undo") as HTMLButtonElement;
    undoBtn.disabled = !(this.undo.length && this.speed === 0);
    this.root.querySelectorAll(".speed button").forEach((b) => b.classList.toggle("on", Number((b as HTMLElement).dataset.v) === this.speed));
  }

  say(text: string, kind: "" | "bad" | "good" = "") {
    if (!text) return;
    const t = el("div", "toast " + kind, esc(text));
    this.toastsEl.append(t);
    while (this.toastsEl.children.length > 3) this.toastsEl.firstElementChild!.remove();
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 420); }, 4200);
  }

  setSpeed(v: number) {
    if (this.ended) return;
    if (v > 0) this.lastSpeed = v;
    this.speed = v;
    sound.wake();
    if (v === 0) this.save();
  }
  togglePause() { this.setSpeed(this.speed ? 0 : this.lastSpeed); }

  // ───────────────────────── doing things ─────────────────────────

  /** Runs something the player does: remembers the state for undo, tells them if it can't be done. */
  act(fn: () => Result, quiet = false): Result {
    const before = this.speed === 0 ? this.g.snapshot() : null;
    const res = fn();
    if (res.ok) {
      if (before) { this.undo.push(before); if (this.undo.length > 30) this.undo.shift(); }
      if (!quiet) sound.ui("build");
      this.refresh();
      this.checkAch();
    } else if (res.why) { this.say(res.why, "bad"); sound.ui("error"); }
    return res;
  }

  private setLine(line: number, stops: number[]): Plan {
    const res = this.act(() => {
      const r = this.g.setLine(line, stops);
      if (!r.ok && r.needTunnel) return this.g.setLine(line, stops, true);
      return r;
    }) as Plan;
    if (res.ok && res.cost) this.say(`Built for ${res.cost}.`);
    if (res.ok && this.g.s.segments.some((x) => x.ferry)) this.tut.hint("ferry");
    return res;
  }

  /**
   * Changes a line from a tap or a button, where there was no preview of the price:
   * if a bridge or a tunnel has to be paid for, ask first.
   */
  private setLineAsk(line: number, stops: number[], then?: (ok: boolean) => void) {
    const g = this.g;
    let plan = g.planLine(line, stops);
    if (!plan.ok && plan.needTunnel) plan = g.planLine(line, stops, true);
    if (!plan.ok || !plan.cost) { then?.(this.setLine(line, stops).ok); return; }
    const water = plan.lay?.some((x) => x.ferry) ? "a ferry" : "a bridge";
    const what = plan.needTunnel ? (plan.lay?.some((x) => x.bridge) ? "a tunnel and " + water : "a tunnel") : water;
    const was = this.speed;
    this.openModal(`<h2>Build ${what}?</h2><p class="sub">This change needs ${what}. It costs <b>${plan.cost}</b>; you have ${num(Math.floor(g.s.money))}.</p>
      <div class="menu"><button class="btn primary" data-m="yes">Build for ${plan.cost}</button><button class="btn" data-m="no">Leave it</button></div>`, (act) => {
      this.closeModal(); this.speed = was;
      then?.(act === "yes" ? this.setLine(line, stops).ok : false);
    });
  }

  private undoLast() {
    if (this.speed !== 0) return;
    const s = this.undo.pop();
    if (!s) return;
    this.g.load(s);
    this.g.s.events = [];
    sound.ui("undo");
    this.closePanel();
    this.refresh();
  }

  private refresh() { this.panelHtml = ""; this.renderPanel(); }

  // ───────────────────────── pointers ─────────────────────────

  private bind() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => this.pDown(e));
    c.addEventListener("pointermove", (e) => this.pMove(e));
    c.addEventListener("pointerup", (e) => this.pUp(e));
    c.addEventListener("pointercancel", (e) => this.pUp(e, true));
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0016));
    }, { passive: false });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    // A tap on the map acts on finger-up (and may open a sheet there). Without this, the browser's own click for the
    // same tap arrives a moment later on whatever opened under the finger: a station tap also bought a hub.
    c.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }

  private zoomAt(px: number, py: number, f: number) {
    const r = this.r, wx = r.wx(px), wy = r.wy(py);
    r.cam.z *= f; r.clampCam(this.g);
    r.cam.x = wx - (px - r.w / 2) / r.cam.z; r.cam.y = wy - (py - r.h / 2) / r.cam.z;
    r.clampCam(this.g);
    this.auto = false;
  }

  private pos(e: PointerEvent) { const rect = this.canvas.getBoundingClientRect(); return { x: e.clientX - rect.left, y: e.clientY - rect.top }; }

  private pDown(e: PointerEvent) {
    sound.wake();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z: this.r.cam.z };
      this.drag = null; this.down = null; this.look.preview = null; this.noteEl.style.display = "none";
      return;
    }
    if (this.pointers.size > 2) return;
    this.down = { x: p.x, y: p.y, hit: this.hit(p.x, p.y), moved: false };
  }

  private pMove(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.pos(e), prev = this.pointers.get(e.pointerId)!;
    this.pointers.set(e.pointerId, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const r = this.r, wx = r.wx(this.pinch.mx), wy = r.wy(this.pinch.my);
      r.cam.z = this.pinch.z * (d / this.pinch.d); r.clampCam(this.g);
      r.cam.x = wx - (mx - r.w / 2) / r.cam.z; r.cam.y = wy - (my - r.h / 2) / r.cam.z;
      r.clampCam(this.g);
      this.pinch.mx = mx; this.pinch.my = my; this.pinch.z = r.cam.z; this.pinch.d = d;
      this.auto = false;
      return;
    }
    const dn = this.down;
    if (!dn) return;
    if (!dn.moved) {
      if (Math.hypot(p.x - dn.x, p.y - dn.y) < (e.pointerType === "mouse" ? 5 : 9)) return;
      dn.moved = true;
      this.drag = this.startDrag(dn.hit);
    }
    if (!this.drag) return;
    if (this.drag.kind === "pan") {
      this.r.cam.x -= (p.x - prev.x) / this.r.cam.z; this.r.cam.y -= (p.y - prev.y) / this.r.cam.z;
      this.r.clampCam(this.g); this.auto = false;
      return;
    }
    this.dragLine(this.drag, p.x, p.y);
  }

  private pUp(e: PointerEvent, cancel = false) {
    const had = this.pointers.delete(e.pointerId);
    if (this.pinch) { if (this.pointers.size < 2) { this.pinch = null; this.down = null; this.drag = null; } return; }
    if (!had) return;
    const dn = this.down, drag = this.drag;
    this.down = null; this.drag = null;
    this.look.preview = null; this.noteEl.style.display = "none";
    if (!dn || cancel) return;
    if (!dn.moved) { this.tap(dn.hit); return; }
    if (drag && drag.kind !== "pan") this.commit(drag);
  }

  private startDrag(hit: Hit | null): Drag {
    const g = this.g, s = g.s;
    if (this.ended || !hit) return { kind: "pan" };
    if (hit.t === "grip") {
      const line = s.lines[hit.line];
      this.select(hit.line);
      return { kind: "extend", line: hit.line, end: hit.end, index: 0, base: line.stops.slice(), stops: hit.end ? line.stops.slice() : line.stops.slice().reverse(), tunnel: false };
    }
    if (hit.t === "station") {
      // A new line, if one is free; otherwise pull on a line that ends here.
      const sel = s.lines[this.look.selLine];
      // Dragging on from the end of the line just drawn carries that line on.
      if (sel && sel.stops.length >= 2 && !g.isLoop(sel) && (sel.stops[0] === hit.id || sel.stops[sel.stops.length - 1] === hit.id)) {
        const end = sel.stops[sel.stops.length - 1] === hit.id ? 1 : 0;
        return { kind: "extend", line: sel.id, end, index: 0, base: sel.stops.slice(), stops: end ? sel.stops.slice() : sel.stops.slice().reverse(), tunnel: false };
      }
      const free = sel && sel.stops.length < 2 ? sel : s.lines.find((l) => l.stops.length < 2);
      if (free) { this.select(free.id); return { kind: "new", line: free.id, end: 1, index: 0, base: [], stops: [hit.id], tunnel: false }; }
      const ends = s.lines.filter((l) => !g.isLoop(l) && (l.stops[0] === hit.id || l.stops[l.stops.length - 1] === hit.id));
      const line = ends.find((l) => l.id === this.look.selLine) ?? ends[0];
      if (line) {
        const end = line.stops[line.stops.length - 1] === hit.id ? 1 : 0;
        this.select(line.id);
        return { kind: "extend", line: line.id, end, index: 0, base: line.stops.slice(), stops: end ? line.stops.slice() : line.stops.slice().reverse(), tunnel: false };
      }
      this.say(s.ownedLines < MAX_LINES ? "All lines are in use. Buy another with +, or pull on the end of a line." : "All eight lines are in use. Pull on the end of a line instead.", "bad");
      return { kind: "pan" };
    }
    if (hit.t === "line") {
      const line = s.lines[hit.line];
      this.select(hit.line);
      return { kind: "insert", line: hit.line, end: 1, index: hit.index, base: line.stops.slice(), stops: line.stops.slice(), tunnel: false };
    }
    return { kind: "pan" };
  }

  private stationNear(px: number, py: number, pad = 12): number {
    const r = this.r;
    let best = -1, bd = Infinity;
    for (const st of this.g.s.stations) {
      if (!st.open) continue;
      const d = Math.hypot(r.sx(st.x) - px, r.sy(st.y) - py);
      if (d < r.stationR(st) + pad && d < bd) { bd = d; best = st.id; }
    }
    return best;
  }

  private dragLine(d: Exclude<Drag, { kind: "pan" }>, px: number, py: number) {
    const g = this.g, r = this.r;
    const h = this.stationNear(px, py, 14);
    let stops = d.stops;
    if (d.kind === "insert") {
      stops = h >= 0 && !d.base.includes(h) ? [...d.base.slice(0, d.index + 1), h, ...d.base.slice(d.index + 1)] : d.base.slice();
      d.stops = stops;
    } else if (h >= 0) {
      const n = stops.length, closed = n > 3 && stops[0] === stops[n - 1];
      if (h === stops[n - 1]) { /* still there */ }
      else if (n >= 2 && h === stops[n - 2]) stops.pop();
      else if (closed) { /* a closed loop takes no more */ }
      else if (!stops.includes(h)) stops.push(h);
      else if (h === stops[0] && n >= 3) stops.push(h);
    }
    const real = d.kind === "extend" && d.end === 0 ? stops.slice().reverse() : stops;
    let note = "", ok = true;
    d.tunnel = false;
    if (real.length >= 2 && real.join() !== d.base.join()) {
      let plan = g.planLine(d.line, real);
      if (!plan.ok && plan.needTunnel) { plan = g.planLine(d.line, real, true); d.tunnel = true; if (plan.ok) note = `Tunnel ${plan.cost}`; }
      else if (plan.ok && plan.cost) note = `${plan.lay?.some((x) => x.ferry) ? "Ferry" : "Bridge"} ${plan.cost}`;
      if (!plan.ok) { ok = false; note = plan.why ?? ""; }
    }
    const pv: Preview = { line: d.line, stops: real, ok, note };
    if (h < 0 && d.kind !== "insert") pv.loose = { x: r.wx(px), y: r.wy(py), from: stops[stops.length - 1] };
    if (h < 0 && d.kind === "insert") pv.loose = { x: r.wx(px), y: r.wy(py), from: d.base[d.index] };
    this.look.preview = pv;
    if (note) {
      this.noteEl.textContent = note; this.noteEl.className = "note" + (ok ? "" : " bad");
      this.noteEl.style.display = ""; this.noteEl.style.left = Math.max(70, Math.min(r.w - 70, px)) + "px"; this.noteEl.style.top = Math.max(70, py - 26) + "px";
    } else this.noteEl.style.display = "none";
  }

  private commit(d: Exclude<Drag, { kind: "pan" }>) {
    const real = d.kind === "extend" && d.end === 0 ? d.stops.slice().reverse() : d.stops;
    if (real.join() === d.base.join()) return;
    if (real.length < 2) {
      if (d.kind === "extend") {
        const had = this.g.s.trains.some((t) => t.line === d.line);
        if (this.setLine(d.line, []).ok) this.say(had ? "Line cleared. Its trains are back in the depot." : "Line cleared.");
      }
      return;
    }
    if (this.setLine(d.line, real).ok) this.tut.did("line");
  }

  private hit(px: number, py: number): Hit | null {
    const g = this.g, s = g.s, r = this.r, z = r.cam.z;
    const wx = r.wx(px), wy = r.wy(py);
    // The grips at the ends of lines.
    let best: Hit | null = null, bd = 20;
    for (const line of s.lines) for (const end of [0, 1] as const) {
      const tip = r.gripAt(g, line.id, end);
      if (!tip) continue;
      const d = Math.hypot(r.sx(tip.x) - px, r.sy(tip.y) - py);
      const stId = line.stops[end ? line.stops.length - 1 : 0], st = s.stations[stId];
      const dSt = Math.hypot(r.sx(st.x) - px, r.sy(st.y) - py);
      if (d < bd && d < dSt) { bd = d; best = { t: "grip", line: line.id, end }; }
    }
    if (best) return best;
    const st = this.stationNear(px, py, 10);
    if (st >= 0) return { t: "station", id: st };
    for (const t of s.trains) {
      const p = g.trainAt(t, 4);
      if (p && Math.hypot(r.sx(p.x) - px, r.sy(p.y) - py) < 15) return { t: "train", id: t.id };
    }
    for (const cr of g.crossings) if (Math.hypot(r.sx(cr.x) - px, r.sy(cr.y) - py) < 13) return { t: "cross", key: cr.key };
    // Lines: the nearest track, then the nearest line on it.
    const tol = (11 + r.lineW) / z;
    let segBest = -1, sd = tol, along = 0;
    for (const seg of s.segments) {
      const n = nearestOn(g.paths.get(seg.id)!, wx, wy);
      if (n.dist < sd) { sd = n.dist; segBest = seg.id; along = n.d; }
    }
    if (segBest < 0) return null;
    const seg = g.segById.get(segBest)!;
    const lines = s.lines.filter((l) => (g.lineSegs.get(l.id) ?? []).includes(seg));
    if (!lines.length) return { t: "seg", seg: segBest };
    void along;
    const line = lines.find((l) => l.id === this.look.selLine) ?? lines[0];
    let index = 0;
    for (let i = 0; i + 1 < line.stops.length; i++) {
      const a = line.stops[i], b = line.stops[i + 1];
      if ((a === seg.a && b === seg.b) || (a === seg.b && b === seg.a)) { index = i; break; }
    }
    return { t: "line", line: line.id, seg: segBest, index };
  }

  private tap(hit: Hit | null) {
    if (this.ended) return;
    sound.ui("tap");
    if (this.editLine >= 0 && hit?.t === "station") { this.tapEdit(hit.id); return; }
    if (!hit) { this.closePanel(); this.look.selLine = -1; return; }
    if (hit.t === "station") this.open({ t: "station", id: hit.id });
    else if (hit.t === "grip") this.open({ t: "line", line: hit.line, seg: -1 });
    else if (hit.t === "line") this.open({ t: "line", line: hit.line, seg: hit.seg });
    else if (hit.t === "seg") this.open({ t: "seg", seg: hit.seg });
    else if (hit.t === "cross") this.open({ t: "cross", key: hit.key });
    else if (hit.t === "train") {
      const t = this.g.s.trains.find((x) => x.id === hit.id);
      if (t) { this.open({ t: "line", line: t.line, seg: this.g.trainAt(t)?.seg ?? -1 }); this.look.selTrain = t.id; }
    }
  }

  /** Building a line by tapping stations one after another. */
  private tapEdit(id: number) {
    const line = this.g.s.lines[this.editLine];
    if (!line) return;
    const stops = line.stops.slice(), n = stops.length;
    let next: number[];
    if (n === 0) {
      if (this.tapFirst < 0 || this.tapFirst === id) { this.tapFirst = this.tapFirst === id ? -1 : id; this.look.rings = this.tapFirst >= 0 ? [this.tapFirst] : []; this.showMode(); return; }
      next = [this.tapFirst, id];
      this.tapFirst = -1; this.look.rings = [];
    } else if (id === stops[n - 1]) next = stops.slice(0, -1);
    else if (id === stops[0] && !this.g.isLoop(line)) next = n >= 3 ? [...stops, id] : stops.slice(1);
    else if (stops.includes(id)) next = stops.filter((x) => x !== id);
    else {
      // Add it to the nearer end.
      const st = this.g.s.stations[id], a = this.g.s.stations[stops[0]], b = this.g.s.stations[stops[n - 1]];
      next = Math.hypot(a.x - st.x, a.y - st.y) < Math.hypot(b.x - st.x, b.y - st.y) ? [id, ...stops] : [...stops, id];
    }
    if (next.length < 2) next = [];
    this.setLineAsk(this.editLine, next, (ok) => { if (ok) this.tut.did("line"); if (this.editLine >= 0) this.showMode(); });
  }
  private tapFirst = -1;

  private startTapEdit(line: number) {
    this.closePanel();
    this.editLine = line; this.tapFirst = -1;
    this.select(line);
    this.showMode();
  }
  private stopTapEdit() {
    this.editLine = -1; this.tapFirst = -1; this.look.rings = [];
    this.modeEl?.remove(); this.modeEl = null;
  }
  private showMode() {
    if (!this.modeEl) { this.modeEl = el("div", "mode"); this.root.append(this.modeEl); }
    const line = this.g.s.lines[this.editLine];
    const txt = line.stops.length < 2 ? (this.tapFirst >= 0 ? "Now tap the next station" : "Tap two stations to start the line") : "Tap stations to add or remove them";
    this.modeEl.innerHTML = `<span style="color:${LINE_COLORS[line.color]}">●</span> ${txt} <button data-act="tapdone">Done</button>`;
  }

  // ───────────────────────── the sheets ─────────────────────────

  private select(line: number) { this.look.selLine = line; }

  private open(p: Panel) {
    if (this.editLine >= 0) this.stopTapEdit();
    this.panel = p;
    this.look.selSeg = p.t === "line" ? p.seg : p.t === "seg" ? p.seg : -1;
    this.look.selStation = p.t === "station" ? p.id : -1;
    this.look.selTrain = -1;
    if (p.t === "line") this.look.selLine = p.line;
    this.look.focus = p.t === "line";
    this.panelHtml = "";
    this.renderPanel();
    this.root.classList.add("has-panel");
  }

  closePanel() {
    this.panel = null;
    this.panelEl?.remove(); this.panelEl = null; this.panelHtml = "";
    this.look.selSeg = -1; this.look.selStation = -1; this.look.selTrain = -1; this.look.focus = false;
    this.root.classList.remove("has-panel");
  }

  private money(n: number) { return this.g.free || n === 0 ? "free" : String(n); }

  private segHtml(segId: number): string {
    const g = this.g, s = g.s, seg = g.segById.get(segId);
    if (!seg) return "";
    const path = g.paths.get(seg.id)!;
    const a = s.stations[seg.a], b = s.stations[seg.b];
    const km = Math.round(path.len * g.map.km / 5) * 5;
    const bits = [seg.double ? "double track" : "single track", `${num(km)} km`];
    if (path.water > 0) bits.push(seg.ferry ? "ferry" : "bridge");
    if (path.mountain > 0) bits.push(seg.tunnel ? "tunnel" : path.volcano > 0 ? "volcano" : "steep");
    const hot = path.volcano > 0 && !seg.tunnel;
    let h = `<div class="lab">Track · ${esc(a.name)} – ${esc(b.name)}</div><p>${bits.join(" · ")}${!seg.double ? ". Trains going opposite ways take turns." : ""}${g.isSteep(seg) ? " Only mountain railcars climb steep track." : ""}${hot ? " No tunnel goes through a volcano." : ""}${seg.ferry ? " Trains cross slowly by ferry; a bridge lets them run at full speed." : ""}</p><div class="row">`;
    if (!seg.double) h += `<button class="btn small primary" data-act="double" data-id="${seg.id}"${s.twist === "single-track" ? " disabled" : ""}>Double track <span class="price">${s.vouchers.double > 0 ? "voucher" : this.money(g.price("double", seg))}</span></button>`;
    else h += `<button class="btn small ghost" data-act="undouble" data-id="${seg.id}">Remove second track <span class="price">+${Math.round(seg.paidDouble / 2)}</span></button>`;
    if (seg.ferry) h += `<button class="btn small primary" data-act="bridge" data-id="${seg.id}">Bridge <span class="price">${this.money(g.price("bridge", seg))}</span></button>`;
    if (path.mountain > 0 && !seg.tunnel && !hot) h += `<button class="btn small primary" data-act="tunnel" data-id="${seg.id}"${s.twist === "no-tunnels" ? " disabled" : ""}>Tunnel <span class="price">${s.vouchers.tunnel > 0 ? "voucher" : this.money(g.price("tunnel", seg))}</span></button>`;
    if (!g.segUsed(seg)) h += `<button class="btn small ghost" data-act="rmtrack" data-id="${seg.id}">Remove track <span class="price">+${Math.round((seg.paidBridge + seg.paidDouble + seg.paidTunnel) / 2)}</span></button>`;
    return h + "</div>";
  }

  private renderPanel() {
    const p = this.panel;
    if (!p) return;
    const g = this.g, s = g.s;
    let h = "";
    const head = (title: string) => `<div class="head"><h3>${title}</h3><button class="x" data-act="close" aria-label="Close">×</button></div>`;
    if (p.t === "line") {
      const line = s.lines[p.line];
      if (!line) { this.closePanel(); return; }
      const col = LINE_COLORS[line.color];
      const trains = s.trains.filter((t) => t.line === line.id);
      h += head(`<span class="dot" style="background:${col}"></span>${LINE_NAMES[line.color]} line`);
      if (p.seg >= 0 && g.segById.has(p.seg)) {
        h += this.segHtml(p.seg);
        const others = s.lines.filter((l) => l.id !== line.id && (g.lineSegs.get(l.id) ?? []).some((x) => x && x.id === p.seg));
        if (others.length) h += `<div class="row"><span style="font-size:12px;color:var(--soft);font-weight:700">Also here:</span>${others.map((l) => `<button class="chipl" style="background:${LINE_COLORS[l.color]};width:28px;height:28px" data-act="openline" data-id="${l.id}" aria-label="${LINE_NAMES[l.color]} line"></button>`).join("")}</div>`;
      }
      h += `<div class="lab">Trains</div>`;
      if (!trains.length) h += `<p>No trains yet. Add one below.</p>`;
      for (const t of trains) {
        const cap = g.capacity(t), load = t.type === "freight" ? t.crates : t.pax.length;
        h += `<div class="trainrow"><div class="nm">${TRAINS[t.type].name}<small>${load}/${cap} ${t.type === "freight" ? "crates" : "seats"}</small></div>
          <div class="step" title="Wagons"><button data-act="wagon-" data-id="${t.id}"${t.wagons ? "" : " disabled"} aria-label="Remove a wagon">−</button><span>${t.wagons}</span><button data-act="wagon+" data-id="${t.id}"${t.wagons < g.maxWagons(t.type) ? "" : " disabled"} aria-label="Add a wagon">+</button></div>
          <button class="btn small ghost" data-act="rmtrain" data-id="${t.id}">To depot</button></div>`;
      }
      if (trains.length) h += `<p style="margin-top:6px">A wagon ${s.depotWagons ? "comes from the depot" : g.free ? "is free" : "costs " + g.price("wagon")}. Longer trains carry more but take longer at platforms.</p>`;
      h += `<div class="lab">Add a train</div><div class="addtrain">`;
      for (const type of TRAIN_TYPES) {
        if (!s.unlocked[type]) continue;
        const fit = g.trainFits(line.id, type);
        const price = s.depot[type] > 0 ? `depot ${s.depot[type]}` : this.money(g.price(type));
        h += `<button class="btn" data-act="addtrain" data-type="${type}"${fit.ok ? "" : " disabled"}><span>${TRAINS[type].name}<small>${TRAINS[type].about}</small></span><span class="price">${price}</span></button>`;
      }
      h += `</div>`;
      if (g.lineSteep(line)) h += `<p style="margin-top:6px">This line has steep track: only mountain railcars can run on it. ${(g.lineSegs.get(line.id) ?? []).some((x) => g.isSteep(x) && g.paths.get(x.id)!.volcano > 0) ? "No tunnel goes through a volcano: for other trains, lay the line round it." : "Tap the steep part to build a tunnel for other trains."}</p>`;
      const locked = TRAIN_TYPES.filter((t) => !s.unlocked[t] && s.twist !== "regio-only");
      if (locked.length && !g.free) h += `<p style="margin-top:6px">Still to come: ${locked.map((t) => `${TRAINS[t].name} (day ${g.c.unlock[t] + 1})`).join(", ")}.</p>`;
      h += `<div class="lab">Stops</div><div class="stops">`;
      const loop = g.isLoop(line);
      line.stops.forEach((id, i) => { if (loop && i === line.stops.length - 1) return; h += `<span>${esc(s.stations[id].name)}<button data-act="rmstop" data-i="${i}" aria-label="Remove ${esc(s.stations[id].name)}">×</button></span>`; });
      h += `</div>${loop ? `<p>This line runs in a circle.</p>` : ""}<div class="row" style="margin-top:10px"><button class="btn small" data-act="tapedit">Tap stations to edit</button><button class="btn small ghost" data-act="clearline">Clear line</button></div>`;
    } else if (p.t === "seg") {
      if (!g.segById.has(p.seg)) { this.closePanel(); return; }
      h += head("Unused track") + this.segHtml(p.seg) + `<p>No line runs here, but what was built stays. Draw a line over it to use it again.</p>`;
    } else if (p.t === "station") {
      const st = s.stations[p.id];
      const hub = g.isHub(st);
      h += head(`${kindIcon(st.kind, 22)} ${esc(st.name)}`);
      h += `<p>${KIND_NAME[st.kind]}${hub ? " · hub" : ""}${st.kind === "cargo" ? `. ${st.crates} crates waiting. Freight trains take them to cities and hubs for money.` : `. ${st.waiting.length} waiting${st.waiting.some((x) => x.late) ? `, ${st.waiting.filter((x) => x.late).length} of them late` : ""}.`}</p>`;
      if (st.kind !== "cargo") {
        const by = PASSENGER_KINDS.map((k) => [k, st.waiting.filter((x) => x.dest === k).length] as const).filter((x) => x[1]);
        if (by.length) h += `<div class="row">${by.map(([k, n]) => `<span class="stops"><span>${kindIcon(k, 14)}&nbsp;${n}&nbsp;</span></span>`).join("")}</div>`;
        if (!hub) h += `<div class="row"><button class="btn small primary" data-act="hub" data-id="${st.id}">Make it a hub <span class="price">${s.vouchers.hub > 0 ? "voucher" : this.money(g.price("hub"))}</span></button></div><p>Express and high-speed trains stop at hubs. Hubs also send more travellers and take freight.</p>`;
        else h += `<p>Express and high-speed trains stop here.</p>`;
      }
      const lines = s.lines.filter((l) => l.stops.includes(st.id));
      if (lines.length) h += `<div class="lab">Lines here</div><div class="row">${lines.map((l) => `<button class="chipl" style="background:${LINE_COLORS[l.color]}" data-act="openline" data-id="${l.id}" aria-label="${LINE_NAMES[l.color]} line">${s.trains.filter((t) => t.line === l.id).length}</button>`).join("")}</div>`;
      else h += `<p><b>Not connected.</b> Drag from here to another station, or pull a line's end over here.</p>`;
    } else {
      const cr = g.crossings.find((x) => x.key === p.key);
      if (!cr) { this.closePanel(); return; }
      const fly = s.flyovers[cr.key] != null;
      h += head(fly ? "Flyover" : "Level crossing");
      h += fly ? `<p>Trains pass over and under each other here without waiting.</p><div class="row"><button class="btn small ghost" data-act="unfly" data-key="${cr.key}">Remove <span class="price">+${Math.round(s.flyovers[cr.key] / 2)}</span></button></div>`
        : `<p>Two tracks cross here. Only one train may pass at a time; the other waits.</p><div class="row"><button class="btn small primary" data-act="fly" data-key="${cr.key}">Build a flyover <span class="price">${s.vouchers.flyover > 0 ? "voucher" : this.money(g.price("flyover"))}</span></button></div>`;
    }
    if (h === this.panelHtml) return;
    this.panelHtml = h;
    if (!this.panelEl) {
      this.panelEl = el("div", "panel");
      this.panelEl.addEventListener("pointerdown", () => { this.panelBusy = true; });
      this.panelEl.addEventListener("pointerup", () => { setTimeout(() => { this.panelBusy = false; }, 60); });
      this.panelEl.addEventListener("pointercancel", () => { this.panelBusy = false; });
      this.root.append(this.panelEl);
    }
    const top = this.panelEl.scrollTop;
    this.panelEl.innerHTML = h;
    this.panelEl.scrollTop = top;
  }

  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (!b || (b as HTMLButtonElement).disabled) return;
    sound.wake();
    const g = this.g, act = b.dataset.act!, id = Number(b.dataset.id);
    const p = this.panel;
    switch (act) {
      case "menu": this.showMenu(); break;
      case "speed": this.setSpeed(Number(b.dataset.v)); this.tut.did("speed"); sound.ui("tap"); break;
      case "undo": this.undoLast(); break;
      case "fit": this.auto = true; sound.ui("tap"); break;
      case "close": this.closePanel(); break;
      case "tapdone": this.stopTapEdit(); break;
      case "line": {
        sound.ui("tap");
        const line = g.s.lines[id];
        if (line.stops.length < 2) this.startTapEdit(id);
        else if (p?.t === "line" && p.line === id) this.closePanel();
        else this.open({ t: "line", line: id, seg: -1 });
        this.tut.did("chip");
        break;
      }
      case "openline": this.open({ t: "line", line: id, seg: p?.t === "line" ? p.seg : -1 }); break;
      case "buyline": { const r = this.act(() => g.buyLine()); if (r.ok) this.say("A new line is yours. Drag between stations to draw it.", "good"); break; }
      case "addtrain": if (p?.t === "line") { const r = this.act(() => g.addTrain(p.line, b.dataset.type as TrainType)); if (r.ok) this.tut.did("train"); } break;
      case "rmtrain": this.act(() => g.removeTrain(id)); break;
      case "wagon+": this.act(() => g.addWagon(id)); break;
      case "wagon-": this.act(() => g.removeWagon(id)); break;
      case "rmstop": if (p?.t === "line") {
        const line = g.s.lines[p.line], i = Number(b.dataset.i);
        let stops = line.stops.slice();
        if (g.isLoop(line)) { stops.pop(); stops.splice(i, 1); if (i === 0) { /* open the circle */ } }
        else stops.splice(i, 1);
        if (stops.length < 2) stops = [];
        const empty = !stops.length;
        this.setLineAsk(p.line, stops, (ok) => { if (ok && empty) this.closePanel(); });
      } break;
      case "clearline": if (p?.t === "line") { this.setLine(p.line, []); this.closePanel(); } break;
      case "tapedit": if (p?.t === "line") this.startTapEdit(p.line); break;
      case "double": { const r = this.act(() => g.upgrade(id, "double")); if (r.ok) this.tut.did("double"); break; }
      case "undouble": this.act(() => g.demolish(id, "double")); break;
      case "tunnel": this.act(() => g.upgrade(id, "tunnel")); break;
      case "bridge": this.act(() => g.upgrade(id, "bridge")); break;
      case "rmtrack": if (this.act(() => g.demolish(id, "track")).ok) this.closePanel(); break;
      case "hub": this.act(() => g.makeHub(id)); break;
      case "fly": this.act(() => g.flyover(b.dataset.key!)); break;
      case "unfly": this.act(() => g.removeFlyover(b.dataset.key!)); break;
    }
  }

  private key(e: KeyboardEvent) {
    if (this.modal || e.metaKey || e.ctrlKey) {
      if (e.key === "z" && (e.metaKey || e.ctrlKey) && !this.modal) { this.undoLast(); e.preventDefault(); }
      return;
    }
    if (e.key === " ") { this.togglePause(); this.tut.did("speed"); e.preventDefault(); }
    else if (e.key === "1") this.setSpeed(1);
    else if (e.key === "2") this.setSpeed(2);
    else if (e.key === "3" || e.key === "4") this.setSpeed(4);
    else if (e.key === "z") this.undoLast();
    else if (e.key === "f") this.auto = true;
    else if (e.key === "Escape") { if (this.editLine >= 0) this.stopTapEdit(); else if (this.panel) this.closePanel(); else this.showMenu(); }
  }

  // ───────────────────────── every frame ─────────────────────────

  private resize() {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (!w || !h) return;
    this.r.resize(w, h, Math.min(window.devicePixelRatio || 1, 2.5));
    const wide = w >= 760 && h >= 420;
    this.r.inset = this.o.record ? { top: 36, bottom: 36, left: 8, right: 8 } : { top: 62, bottom: wide ? 66 : 108, left: 10, right: 10 };
    if (this.auto) this.r.cam = this.fitCam();
  }

  private frame(now: number) {
    if (this.dead) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    this.o.record?.frame(this);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const g = this.g;
    if (!this.modal && !this.ended && this.speed > 0 && !this.tut.holding) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= STEP && n < 16) {
        g.step(STEP); this.acc -= STEP; n++;
        if (g.s.events.length) this.events();
        if (g.s.over || g.s.offer) break;
      }
      if (n) this.undo.length = 0;
      if (this.acc > STEP * 4) this.acc = 0;
      if (g.s.offer && !this.modal) this.showCards();
      if (g.s.over && !this.ended) this.finish();
    }
    this.tut.update();
    if (this.auto && !this.drag) {
      const t = this.fitCam(), c = this.r.cam, k = Math.min(1, dt * (this.o.record ? 0.45 : 3));
      c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; c.z += (t.z - c.z) * k;
    }
    this.look.time = this.time;
    this.r.draw(g, this.look);
    this.hud();
    if (this.panel && !this.panelBusy && Math.floor(this.time * 3) !== Math.floor((this.time - dt) * 3)) this.renderPanel();
    if (now > this.saveAt) { this.saveAt = now + 12000; if (this.speed > 0) this.save(); }
    if (now > this.achAt) { this.achAt = now + 1500; this.checkAch(); }
  }

  /** The camera that shows everything: in recording mode close on the network, filling the portrait height. */
  private fitCam() {
    if (this.g.s.mode === "guide") {
      // The guided first line shows its whole small country, below the coach's bubble where there is room for that.
      const r = this.r, top = r.inset.top, bottom = r.inset.bottom;
      const coach = this.root.querySelector(".coach")?.getBoundingClientRect().bottom ?? 0;
      if (coach) r.inset.top = Math.max(top, coach - this.root.getBoundingClientRect().top + 6);
      // In Toki's small box the bars take the bottom 100 px: keep the stations a finger's width above them.
      if (r.h < 420) r.inset.bottom = r.w < 760 ? (r.w <= 560 ? 114 : 100) : 56;
      // Frame the open stations, with room round them (and never closer than a small piece of the country).
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const st of this.g.s.stations) if (st.open) { a = Math.min(a, st.x); b = Math.min(b, st.y); c = Math.max(c, st.x); d = Math.max(d, st.y); }
      const pad = r.h < 420 ? 34 : 60, iw = Math.max(60, r.w - r.inset.left - r.inset.right), ih = Math.max(60, r.h - r.inset.top - r.inset.bottom);
      const z = Math.min(iw / Math.max(260, c - a + pad * 2), ih / Math.max(200, d - b + pad * 2), 3.2);
      const cam = { z, x: (a + c) / 2 - (r.inset.left - r.inset.right) / 2 / z, y: (b + d) / 2 - (r.inset.top - r.inset.bottom) / 2 / z };
      r.inset.top = top; r.inset.bottom = bottom;
      return cam;
    }
    if (!this.o.record) return this.r.fit(this.g);
    const r = this.r, open = this.g.s.stations.filter((x) => x.open);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const st of open) { a = Math.min(a, st.x); b = Math.min(b, st.y); c = Math.max(c, st.x); d = Math.max(d, st.y); }
    if (!open.length) return r.fit(this.g);
    const iw = r.w - r.inset.left - r.inset.right, ih = r.h - r.inset.top - r.inset.bottom;
    const zw = (iw - 110) / Math.max(1, c - a), zh = (ih - 130) / Math.max(1, d - b);
    const z = Math.max(Math.min(zw, zh), Math.min(zh, zw * 1.6, 4.5));
    const t = { z, x: (a + c) / 2, y: (b + d) / 2 };
    this.onMap(t);
    return t;
  }

  /** Recording only: keep the picture on the map, so no empty margin is filmed. */
  private onMap(t: { x: number; y: number; z: number }) {
    const { w, h } = this.g.map, vw = this.r.w / t.z, vh = this.r.h / t.z;
    t.x = vw >= w ? w / 2 : Math.max(vw / 2, Math.min(w - vw / 2, t.x));
    t.y = vh >= h ? h / 2 : Math.max(vh / 2, Math.min(h - vh / 2, t.y));
  }

  private events() {
    const g = this.g, s = g.s;
    for (const e of s.events as SimEvent[]) {
      this.o.record?.event(e);
      switch (e.e) {
        case "depart": sound.note("depart", e.line, e.station, e.type === "hsr" || e.type === "express"); break;
        case "arrive": if (e.n > 0) sound.note("arrive", e.line, e.station, false); break;
        case "station": {
          const st = s.stations[e.station];
          this.say(st.kind === "cargo" ? `Now open for freight: ${st.name}.` : `Now calling at: ${st.name}. Please connect it.`);
          sound.ui("station"); this.tut.did("station");
          // Don't let a new station open unseen: if it is off the screen, show the whole network again.
          const px = this.r.sx(st.x), py = this.r.sy(st.y);
          if (!this.drag && !this.panel && (px < 20 || py < this.r.inset.top || px > this.r.w - 20 || py > this.r.h - this.r.inset.bottom)) this.auto = true;
          break;
        }
        case "late":
          if (this.time - this.lastWarn > 14) { this.lastWarn = this.time; this.say(`We apologise for the delay at ${s.stations[e.station].name}.`, "bad"); }
          break;
        case "unlock":
          this.say(`Now in service: ${TRAINS[e.type].name} trains. ${TRAINS[e.type].about}`, "good"); sound.ui("unlock"); this.tut.hint(e.type);
          break;
        case "season":
          this.say(`${SEASON_NAME[e.season]} timetable now in force.${e.season === "summer" ? " More travellers for the resorts." : e.season === "winter" ? " More travellers for the peaks." : ""}${e.season === "autumn" && g.c.mods.harvest ? " Harvest time: crates pay double." : ""}${e.season === "winter" && g.c.mods.winterSlow < 1 ? " Snow slows the trains outside tunnels." : ""}`);
          this.tut.hint(e.season === "autumn" && g.c.mods.harvest ? "harvest" : "season"); break;
        case "cargo": sound.ui("coin"); break;
        case "star": if (s.mode === "guide") break; this.keepStars(); this.say(`${"★".repeat(e.n)} ${e.n === 1 ? "Target reached. Carry on for more stars." : e.n === 2 ? "Two stars. One more to go." : "Three stars!"}`, "good"); sound.ui("star"); break;
        case "day": sound.ui("day"); break;
        default: break;
      }
    }
    if (s.satisfaction < 30 && this.time - this.lastWarn > 9 && !g.free) {
      this.lastWarn = this.time;
      const w = g.worstStation();
      this.say(s.satisfaction <= 0 ? "Satisfaction is at zero. Service will be suspended unless travellers get moving." : `Satisfaction is low.${w ? ` Travellers at ${w.name} need a train.` : ""}`, "bad");
      sound.ui("warn"); this.tut.hint("sat");
    }
    s.events.length = 0;
  }

  /** Stars count from the moment they are earned, whatever happens to the round afterwards. */
  private keepStars() {
    const s = this.g.s, p = getProfile();
    if (s.mode !== "campaign" || !s.won) return;
    if (s.won > (p.stars[s.country] ?? 0)) p.stars[s.country] = s.won;
    if (s.difficulty === "hard" && s.won > (p.hard[s.country] ?? 0)) p.hard[s.country] = s.won;
    saveProfile();
    sendStars(p);
    sendEvent("star-" + s.country);
  }

  // ───────────────────────── things in front ─────────────────────────

  private openModal(html: string, onClick: (act: string, b: HTMLElement) => void): HTMLElement {
    this.modal?.remove();
    const m = el("div", "modal");
    m.innerHTML = `<div class="sheet">${html}</div>`;
    // A tap that began before the sheet was there (the gifts or the end of a round can appear under a finger that is on a
    // button) is not meant for it. Keyboard clicks have no press and always count.
    let pressed = false;
    m.addEventListener("pointerdown", () => { pressed = true; });
    m.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!pressed && e.detail) return;
      const b = (e.target as HTMLElement).closest("[data-m]") as HTMLElement | null;
      if (b) { sound.wake(); sound.ui("tap"); onClick(b.dataset.m!, b); }
    });
    m.addEventListener("input", (e) => { const t = e.target as HTMLInputElement; if (t.dataset.m) onClick(t.dataset.m, t); });
    this.root.append(m);
    this.modal = m;
    return m;
  }
  private closeModal() { this.modal?.remove(); this.modal = null; this.last = performance.now(); }

  private intro() {
    const g = this.g, s = g.s;
    if (s.mode === "guide") { this.tut.startGuide(); return; }
    if (this.tut.wantsIntro()) { this.tut.start(); return; }
    if (this.net) {
      const net = this.net;
      this.openModal(`<h2>${esc(net.name)}</h2><p class="sub">A network by ${esc(net.by)} in ${g.c.id === "nl" || g.c.id === "us" ? "the " : ""}${esc(g.c.name)}.</p>
        <div class="rule"><b>Your own copy</b>Look around, change anything you like and publish your version. Free build: no money, no losing.</div>
        <div class="menu"><button class="btn primary" data-m="go">Start</button>${net.mine ? "" : `<button class="btn" data-m="report">Report this network</button>`}<button class="btn ghost" data-m="back">Back to the board</button></div>`, (act) => {
        if (act === "back") this.o.onExit();
        else if (act === "report") creations.report(net.id).catch(() => { /* Toki shows its own window */ });
        else this.closeModal();
      });
      return;
    }
    const tw = twistById(s.twist);
    const title = s.mode === "daily" ? "Daily challenge" : s.mode === "free" ? "Free build" : s.mode === "campaign" ? "Campaign" : "Endless";
    const goal = s.mode === "campaign" ? `Carry <b>${num(g.c.target[0])}</b> travellers for one star, ${num(g.c.target[1])} for two, ${num(g.c.target[2])} for three. The round ends if satisfaction stays at zero.`
      : s.mode === "endless" ? `Carry as many travellers as you can. Your score is the number who arrived on time${DIFF[s.difficulty].score > 1 ? ", plus half again on Hard" : ""}.${DIFF[s.difficulty].ranked ? "" : " Easy rounds don't count for the high-score lists."}`
        : s.mode === "daily" ? `${DAILY_DAYS} days, the same for everyone today. Play as often as you like: your best counts.`
          : "No money, no losing. Build the network you like. Set how many travellers come in the menu.";
    this.openModal(`<h2>${esc(g.c.name)}</h2><p class="sub">${title}${s.mode !== "free" && s.mode !== "daily" ? " · " + DIFF[s.difficulty].name : ""}</p>
      <div class="rule"><b>${esc(g.c.rule)}</b>${esc(g.c.ruleText)}</div>
      ${tw ? `<div class="rule"><b>Today: ${esc(tw.name)}</b>${esc(tw.text)}</div>` : ""}
      <p class="sub">${goal}</p>
      <div class="menu"><button class="btn primary" data-m="go">Start</button><button class="btn ghost" data-m="back">Back to the board</button></div>`, (act) => {
      if (act === "back") { this.o.onExit(); return; }
      this.closeModal();
      if (g.map.volcanoes) this.tut.hint("volcano");
    });
  }

  private showCards() {
    const g = this.g, s = g.s;
    if (!s.offer) return;
    if (this.o.record) { this.o.record.offer(this); return; }
    const first = !getProfile().seen.cards;
    const st = s.stats;
    this.openModal(`<h2>End of day ${s.day}</h2><p class="sub">${first ? "Every evening head office sends a gift. Pick one: it is yours for the rest of the round." : `Carried so far: ${num(st.delivered)} · on time: ${Math.round(g.punctuality() * 100)}%. Pick one.`}</p>
      <div class="cards">${s.offer.map((id, i) => { const c = cardById(id); return `<button class="card" data-m="${i}"><span class="tag">GIFT ${i + 1}</span><b>${esc(c.name)}</b><span>${esc(id === "subsidy" ? `${g.subsidy()} in cash for the network.` : c.text)}</span></button>`; }).join("")}</div>`, (act) => {
      const r = g.pick(Number(act));
      if (!r.ok) return;
      getProfile().seen.cards = 1; saveProfile();
      sound.ui("card");
      this.closeModal();
      this.say(`${r.why}: received.`, "good");
      this.refresh();
      this.save();
    });
  }

  private showMenu() {
    const g = this.g, s = g.s, p = getProfile();
    const was = this.speed, guide = s.mode === "guide";
    this.speed = 0;
    const draw = () => {
      this.openModal(`<h2>Paused</h2><p class="sub">${esc(g.c.name)} · day ${s.day + 1} · ${num(s.stats.delivered)} carried</p>
        <div class="menu">
          <button class="btn primary" data-m="resume">Back to the network</button>
          ${g.free ? `<label class="range">Travellers <input type="range" min="0.300" max="2.500" step="0.100" value="${s.crowd}" data-m="crowd"><span id="crowdv">${Math.round(s.crowd * 100)}%</span></label>` : ""}
          <div class="toggles">
            <button class="btn${p.settings.sound ? " on" : ""}" data-m="sound">${ICON.sound.replace("<svg", '<svg width="20" height="20"')}Sounds</button>
            <button class="btn${p.settings.music ? " on" : ""}" data-m="music">${ICON.music.replace("<svg", '<svg width="20" height="20"')}Network music</button>
            <button class="btn${p.settings.dark ? " on" : ""}" data-m="dark">${ICON.moon.replace("<svg", '<svg width="20" height="20"')}Dark</button>
          </div>
          <button class="btn" data-m="help">How to play</button>
          ${guide ? "" : `<button class="btn" data-m="poster">Share my network</button>`}
          ${g.free && shareState() === "ready" ? `<button class="btn" data-m="publish">${ICON.globe.replace("<svg", '<svg width="18" height="18"')}Publish on Toki</button>` : ""}
          ${this.net ? (this.net.mine ? `<button class="btn" data-m="takedown">Take “${esc(this.net.name)}” down from Toki</button>` : `<button class="btn" data-m="report">Report “${esc(this.net.name)}”</button>`) : ""}
          ${g.free || s.mode === "endless" ? `<button class="btn" data-m="end">${g.free ? "Finish" : "End the round and score"}</button>` : ""}
          <button class="btn" data-m="again">Start over</button>
          <button class="btn ghost" data-m="quit">${guide ? "Leave the guide" : "Save and leave"}</button>
        </div>`, (act, b) => {
        switch (act) {
          case "resume": this.closeModal(); this.speed = was; break;
          case "crowd": s.crowd = Number((b as HTMLInputElement).value); (this.modal!.querySelector("#crowdv") as HTMLElement).textContent = Math.round(s.crowd * 100) + "%"; break;
          case "sound": p.settings.sound = !p.settings.sound; sound.sound = p.settings.sound; saveProfile(); draw(); break;
          case "music": p.settings.music = !p.settings.music; sound.music = p.settings.music; saveProfile(); draw(); break;
          case "dark": p.settings.dark = !p.settings.dark; this.look.dark = p.settings.dark; this.root.classList.toggle("dark", p.settings.dark); saveProfile(); draw(); break;
          case "help": this.openModal(helpHtml() + `<div class="menu" style="margin-top:12px"><button class="btn primary" data-m="back">Back</button></div>`, () => draw()); break;
          case "poster": this.showPoster(() => draw()); break;
          case "publish": this.publish(() => draw()); break;
          case "report": if (this.net) creations.report(this.net.id).catch(() => { /* Toki shows its own window */ }); break;
          case "takedown": if (this.net) this.takeDown(() => draw()); break;
          case "end": this.closeModal(); s.over = true; this.finish(); break;
          case "again": if (!guide) saveRun(null); this.o.onAgain(); break;
          case "quit": this.save(); this.o.onExit(); break;
        }
      });
    };
    draw();
  }

  private showPoster(back: () => void) {
    const g = this.g;
    const canvas = makePoster(g, getProfile().settings.dark);
    const url = canvas.toDataURL("image/png");
    this.openModal(`<h2>Your network</h2><p class="sub">${esc(g.c.name)} · ${num(g.s.stats.delivered)} carried · ${Math.round(g.punctuality() * 100)}% on time</p>
      <img class="poster" src="${url}" alt="A map of your network">
      <div class="menu"><button class="btn primary" data-m="share">Share or save the picture</button><button class="btn" data-m="back">Back</button></div>`, async (act) => {
      if (act === "back") { back(); return; }
      const how = await sharePoster(canvas, `My Tackt network in ${g.c.name}: ${num(g.s.stats.delivered)} travellers, ${Math.round(g.punctuality() * 100)}% on time.`);
      if (how !== "shared") this.say("Saving the picture. If nothing happens, press and hold it.");
    });
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    this.speed = 0;
    this.closePanel(); this.stopTapEdit();
    const g = this.g, s = g.s, p = getProfile(), st = s.stats;
    const score = g.score(), pct = Math.round(g.punctuality() * 100);
    if (s.mode !== "guide") saveRun(null);
    // Free build is for building, not for collecting: it does not count towards the totals.
    if (!g.free) { p.totals.travellers += st.delivered; p.totals.trains += st.trainsPlaced; p.totals.rounds++; }
    let title = "Service suspended", sub = "Satisfaction stayed at zero for too long.", extra = "";
    const lost = s.satisfaction <= 0 && s.zeroFor >= BASE.zeroGrace;
    if (s.mode === "guide") {
      const first = !p.seen.guide;
      p.seen.guide = 1;
      sendEvent("guide-done");
      saveProfile();
      this.checkAch(true);
      sound.ui("star");
      const next = countryById("ch");
      this.openModal(`<h2>First line complete!</h2><p class="sub">You drew a line, put trains on it and carried ${num(st.delivered)} travellers. Every country works like this, with a twist of its own.</p>
        <div class="bigstars">🚂</div>
        ${first ? `<div class="rule"><b>Achievement</b>All aboard</div>` : ""}
        <div class="rule"><b>Next stop: ${esc(next.name)}</b>Your first real country. Carry ${num(next.target[0])} travellers for a star; stars open new countries.</div>
        <div class="menu"><button class="btn primary" data-m="next">On to ${esc(next.name)}</button><button class="btn" data-m="again">Practise again</button><button class="btn ghost" data-m="exit">Back to the board</button></div>`, (act) => {
        if (act === "next") (this.o.onNext ?? this.o.onExit)();
        else if (act === "again") this.o.onAgain();
        else this.o.onExit();
      });
      return;
    }
    if (s.mode === "campaign") {
      this.keepStars();
      if (s.won >= 3) { title = "Destination reached"; sub = "Three stars. This network runs like clockwork."; }
      else if (s.won > 0) { title = "Journey ends here"; sub = `${s.won === 1 ? "One star" : "Two stars"} earned before satisfaction ran out.`; }
      else sub = `Carry ${num(g.c.target[0])} travellers for the first star. You carried ${num(st.delivered)}.`;
      extra = `<div class="bigstars">${"★".repeat(s.won)}<i>${"★".repeat(3 - s.won)}</i></div>`;
      const opened = COUNTRIES.filter((c) => c.needs > this.starsAtStart && c.needs <= totalStars(p));
      if (opened.length) extra += `<div class="rule"><b>New on the board</b>${opened.map((c) => esc(c.name)).join(", ")} ${opened.length > 1 ? "are" : "is"} now open.</div>`;
    } else if (s.mode === "endless") {
      const best = p.best[s.country] ?? 0;
      if (!lost) { title = "Round ended"; sub = "You called it a day."; }
      recordEndless(s.country, s.difficulty, score);
      extra = DIFF[s.difficulty].ranked ? `<div class="rule"><b>${score > best ? "New best for " + esc(g.c.name) : "Your best here"}</b>${num(Math.max(score, best))} points${score > best && best ? ` (was ${num(best)})` : ""}</div>` : `<div class="rule"><b>Easy</b>Easy rounds don't count for the high-score lists.</div>`;
    } else if (s.mode === "daily") {
      title = lost ? "Service suspended" : "Daily challenge done";
      sub = lost ? "Satisfaction ran out before the last day." : `${DAILY_DAYS} days run.`;
      const best = p.daily[today()] ?? 0;
      if (this.o.resume?.day === undefined || this.o.resume.day === today()) recordDaily(score);
      extra = `<div class="rule"><b>${score > best ? "New best today" : "Your best today"}</b>${num(Math.max(score, best))} points. Play again to beat it.</div>`;
      sendEvent("daily-played");
    } else { title = "Network complete"; sub = "A fine piece of work."; }
    saveProfile();
    this.checkAch(true);
    sound.ui(s.won || !lost ? "star" : "over");
    const canPublish = shareState() === "ready" && s.lines.some((l) => l.stops.length > 1);
    const show = () => this.openModal(`<h2>${title}</h2><p class="sub">${sub}</p>${extra}
      <div class="stat3"><div><b>${num(st.delivered)}</b><small>carried</small></div><div><b>${pct}%</b><small>on time</small></div><div><b>${num(score)}</b><small>score</small></div></div>
      <p class="sub" style="margin-bottom:10px">${s.day + 1} ${s.day ? "days" : "day"} · ${num(st.crates)} ${st.crates === 1 ? "crate" : "crates"} · ${st.trainsPlaced} ${st.trainsPlaced === 1 ? "train" : "trains"} put into service</p>
      <div class="menu"><button class="btn primary" data-m="again">Play again</button>${canPublish ? `<button class="btn" data-m="publish">${ICON.globe.replace("<svg", '<svg width="18" height="18"')}Publish on Toki</button>` : ""}<button class="btn" data-m="poster">Share my network</button><button class="btn ghost" data-m="exit">Back to the board</button></div>`, (act) => {
      if (act === "again") this.o.onAgain();
      else if (act === "exit") this.o.onExit();
      else if (act === "publish") this.publish(show);
      else this.showPoster(show);
    });
    show();
  }

  // ───────────────────────── keeping things ─────────────────────────

  save() {
    if (this.ended || this.dead || this.g.s.over || this.g.s.mode === "guide") return;
    if (this.g.s.t < 1 && !this.g.s.segments.length) return;
    const s = this.g.snapshot();
    s.events = [];
    saveRun({ state: s, cam: { ...this.r.cam, auto: this.auto }, speed: this.lastSpeed, day: this.o.resume?.day ?? (s.mode === "daily" ? today() : undefined), net: this.net });
  }

  // ───────────────────────── networks on Toki ─────────────────────────

  /** Publishes this network as a Toki creation, so others can open it and build on a copy. */
  private publish(back: () => void) {
    const g = this.g;
    if (!g.s.lines.some((l) => l.stops.length > 1)) { this.say("Draw a line first.", "bad"); return; }
    const pic = makeThumb(g, getProfile().settings.dark);
    let name = (this.net && !this.net.mine ? this.net.name : `${g.c.name} network`).slice(0, 40), busy = false;
    const data = JSON.stringify(networkOf(g));
    const draw = (msg = "", done = false) => this.openModal(`<h2>${done ? "Published" : "Publish on Toki"}</h2><p class="sub">${done ? esc(msg) : "Other players can open your network, look at it and build on their own copy."}</p>
      <img class="thumb" src="${pic}" alt="">
      ${done ? "" : `<input class="field" maxlength="40" value="${esc(name)}" data-m="name" aria-label="Name of the network" enterkeyhint="done">${msg ? `<p class="sub" style="color:var(--red)">${esc(msg)}</p>` : ""}`}
      <div class="menu">${done ? "" : `<button class="btn primary" data-m="go"${busy ? " disabled" : ""}>${busy ? "Publishing…" : "Publish"}</button>`}<button class="btn${done ? " primary" : ""}" data-m="back">${done ? "Done" : "Back"}</button></div>`, (act, b) => {
      if (act === "name") { name = (b as HTMLInputElement).value; return; }
      if (act === "back") { back(); return; }
      if (act !== "go" || busy) return;
      const clean = name.replace(/\s+/g, " ").trim();
      if (!clean) { draw("Give your network a name."); return; }
      busy = true; draw();
      creations.publish(clean, data, pic, this.net?.id ?? null).then(() => {
        busy = false;
        if (unlock("on-the-map")) saveProfile();
        draw(`“${clean}” is on Toki now. Find it under Networks on the board.`, true);
      }).catch((e) => { busy = false; draw(shareError(e)); });
    });
    draw();
  }

  private takeDown(back: () => void) {
    const net = this.net;
    if (!net) return;
    this.openModal(`<h2>Take it down?</h2><p class="sub">“${esc(net.name)}” will no longer be shown to anyone. Your round here stays.</p>
      <div class="menu"><button class="btn red" data-m="yes">Take it down</button><button class="btn" data-m="no">Keep it</button></div>`, (act) => {
      if (act !== "yes") { back(); return; }
      creations.takeDown(net.id).then(() => { this.net = undefined; this.say("Taken down."); back(); }).catch((e) => { this.say(shareError(e), "bad"); back(); });
    });
  }

  private checkAch(end = false) {
    const g = this.g, s = g.s, st = s.stats, p = getProfile();
    const got: string[] = [];
    const give = (id: string, when: boolean) => { if (when && unlock(id)) got.push(id); };
    give("long-line", st.longestLine >= 15);
    give("through-the-alps", s.country === "ch" && st.tunnels > 0);
    give("island-hopper", st.bridges > 0);
    give("full-house", s.lines.filter((l) => l.stops.length > 1 && s.trains.some((t) => t.line === l.id)).length >= 8);
    give("heavy-haul", st.crates >= 200);
    give("bullet", s.trains.filter((t) => t.type === "hsr").length >= 3);
    give("cog-and-rack", st.peaks >= 50);
    give("ferry-tale", st.ferries >= 50);
    if (!g.free) {
      give("on-the-dot", st.bestDayPunctual >= 0.95);
      give("rush-hour-hero", Math.max(st.dayBestDelivered, st.dayDelivered) >= 300);
      if (s.mode === "endless" && DIFF[s.difficulty].ranked) { give("thousand-club", g.score() >= 1000); give("five-thousand", g.score() >= 5000); }
      if (s.mode === "guide") give("all-aboard", s.won >= 1);
      if (s.mode === "campaign") {
        give("first-departure", s.won >= 1);
        give("three-stars", s.won >= 3);
        give("hard-yards", s.won >= 1 && s.difficulty === "hard");
        give("stopping-service", s.won >= 1 && st.onlyRegio);
        give("spotless", s.won >= 3 && g.punctuality() >= 0.9);
      }
    }
    if (end) {
      const star = (ids: string[]) => ids.every((id) => (p.stars[id] ?? 0) >= 1);
      give("europe-pass", star(["ch", "nl", "it", "gb", "fr", "de"]));
      give("asia-pass", star(["jp", "in"]));
      give("americas-pass", star(["br", "us"]));
      give("southern-pass", star(["za", "au"]));
      // The "all twelve" badges count the countries the game opened with.
      give("world-tour", star(FIRST_TWELVE));
      give("gold-standard", FIRST_TWELVE.every((id) => (p.stars[id] ?? 0) >= 3));
      give("far-and-wide", star(NEW_LANDS));
      give("daily-7", p.dailyDays.length >= 7);
      give("ten-thousand", p.totals.travellers >= 10000);
      give("fleet-100", p.totals.trains >= 100);
      give("regular", p.totals.rounds >= 25);
    }
    if (got.length) {
      saveProfile();
      // On Toki, Toki shows the badge itself. Elsewhere, say it here.
      if (!(window as unknown as { toki?: unknown }).toki) for (const id of got) { const a = ACHIEVEMENTS.find((x) => x.id === id); if (a) this.say(`${a.icon} Achievement: ${a.name}`, "good"); }
    }
  }

  /** For the tutorial. */
  get paused() { return this.speed === 0; }
  ring(ids: number[]) { this.look.rings = ids; }
  pulse(sel: string, on: boolean) { this.root.querySelectorAll(sel).forEach((e) => e.classList.toggle("pulse", on)); }
  fitNow() { this.auto = true; }
  get dayLength() { return DAY; }
}
