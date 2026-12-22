// The guided first line (Luxembourg), the guided first round in Switzerland, and the one-off tips that explain
// new things when they first appear.

import { GUIDE_TARGET } from "../sim/rules";
import { getProfile, saveProfile } from "../store";
import { sendEvent } from "../toki";
import { el } from "./dom";
import type { Play } from "./play";

const TIPS: Record<string, string> = {
  express: "<b>Express</b> trains stop only at <b>hubs</b> (stations with a double outline) and at the ends of their line. Good for long lines with many small stops.",
  hsr: "<b>High-speed</b> trains are the fastest of all. They stop at hubs only and need <b>double track</b> for full speed.",
  freight: "A <b>freight yard</b> (the hexagon) has opened. Run a <b>Freight</b> train from it to a city or hub: every crate pays. Freight is slow, so keep it off your busiest track.",
  railcar: "Track through mountains is <b>steep</b>. Only the <b>mountain railcar</b> climbs it, unless you pay for a tunnel. Peaks are popular in winter.",
  season: "The seasons change every three days. Summer sends crowds to the resorts, winter to the peaks.",
  sat: "Red rings mark stations with late travellers. Send more trains, hang on wagons, or double the track where trains queue.",
  cross: "Where two tracks cross, only one train passes at a time. Tap the little diamond to build a <b>flyover</b>.",
  ferry: "Water here is crossed by <b>ferry</b>: cheap to build, but trains cross slowly. Tap the crossing to build a <b>bridge</b> instead.",
  volcano: "The cones on the map are <b>volcanoes</b>. No tunnel goes through one: lay track around it, or run <b>mountain railcars</b> over it.",
  harvest: "<b>Harvest time</b>: in autumn the freight yards fill twice as fast and every crate pays double.",
};

interface Step {
  text: string; rings?: string[]; pulse?: string; hold?: boolean; button?: boolean; done?: () => boolean;
  /** Stats moment sent when the step is done. */
  event?: string;
  /** A text that changes while the step is shown. */
  live?: () => string;
}

export class Tutorial {
  /** While true, time stands still so the player can read and build. */
  holding = false;
  private step = -1;
  private box: HTMLElement | null = null;
  private did_ = new Set<string>();
  private tips: string[] = [];
  private tip = "";
  private newStation = -1;
  private steps: Step[] = [];

  constructor(private p: Play) {}

  private guide = false;
  private liveText = "";

  wantsIntro(): boolean {
    const s = this.p.g.s;
    return s.country === "ch" && s.mode === "campaign" && !getProfile().seen.tutorial;
  }

  /** The guided first line: one small country, each step waits for the player to do it. */
  startGuide() {
    const g = this.p.g;
    this.guide = true;
    const on = (name: string) => g.s.lines.some((l) => l.stops.length > 1 && l.stops.includes(this.id(name)));
    const linked = (a: string, b: string) => g.s.lines.some((l) => l.stops.includes(this.id(a)) && l.stops.includes(this.id(b)));
    const served = () => g.s.lines.every((l) => l.stops.length < 2 || g.s.trains.some((t) => t.line === l.id));
    const chip = ".chipl:not(.empty):not(.buy)";
    this.steps = [
      { text: "Welcome to Tackt! You run the trains. <b>Drag from Luxembourg to Mersch</b> to lay your first line.", rings: ["Luxembourg", "Mersch"], hold: true, done: () => linked("Luxembourg", "Mersch"), event: "guide-line" },
      { text: "A line needs a train. <b>Tap the red dot</b> at the bottom, then add a <b>Regio</b>.", pulse: chip, hold: true, done: () => g.s.trains.length > 0, event: "guide-train" },
      { text: "Now <b>press play</b>. The little shapes at each station are travellers: each wants to go to a station of that shape. The star is the capital, the triangle a village.", pulse: '.speed button[data-v="1"]', done: () => !this.p.paused && g.s.t > 0.5 },
      { text: "Watch your train pick them up and drop them off. Every traveller who arrives pays a fare.", done: () => g.s.stats.delivered > 0, event: "guide-delivered" },
      { text: "Your first travellers have arrived! Keep watching: a new station opens soon.", done: () => this.newStation >= 0 },
      { text: "<b>Esch</b> has opened. <b>Drag from Luxembourg to Esch</b> to bring it into your network.", rings: ["Esch"], hold: true, done: () => on("Esch") },
      { text: "More stations, more travellers. <b>Tap a line's dot</b> and add another <b>Regio</b>. Every line needs a train.", pulse: chip, hold: true, done: () => g.s.trains.length >= 2 && served() },
      {
        text: "", live: () => `That's all there is to it. Carry <b>${GUIDE_TARGET} travellers</b> to finish: <b>${Math.min(GUIDE_TARGET, g.s.stats.delivered)}</b> so far. The ▶▶ button runs time faster.`,
        pulse: '.speed button[data-v="2"]', done: () => g.s.over,
      },
    ];
    this.step = 0;
    this.show();
  }

  private id(name: string): number { return this.p.g.s.stations.find((x) => x.name === name)?.id ?? -1; }

  /** The first round in Switzerland. Players who did the guided first line skip what it taught. */
  start(from = getProfile().seen.guide ? 4 : 0) {
    const g = this.p.g;
    const linked = (a: string, b: string) => g.s.lines.some((l) => l.stops.includes(this.id(a)) && l.stops.includes(this.id(b)));
    const allLinked = () => g.s.stations.every((st) => !st.open || g.s.lines.some((l) => l.stops.length > 1 && l.stops.includes(st.id)));
    this.steps = [
      { text: "Welcome to Tackt. You run the railway. <b>Drag from Zurich to Olten</b> to lay your first line.", rings: ["Zurich", "Olten"], hold: true, done: () => linked("Zurich", "Olten") },
      { text: "Now take the line on to <b>Lucerne</b>: pull the little bar at the end of the line, or drag from a station.", rings: ["Lucerne"], hold: true, done: allLinked },
      { text: "A line needs a train. <b>Tap the coloured dot</b> at the bottom, then add a <b>Regio</b>.", pulse: ".chipl:not(.empty):not(.buy)", hold: true, done: () => g.s.trains.length > 0 },
      { text: "Now <b>press play</b>. Travellers show the shape of the place they want to go. They only wait so long: a ring grows around a station as patience runs out.", pulse: '.speed button[data-v="1"]', hold: false, done: () => !this.p.paused && g.s.t > 9 },
      { text: "The bar at the top is <b>satisfaction</b>. Late travellers pull it down, punctual arrivals push it up. If it stays at zero, the round is over.", button: true },
      { text: "Soon a new station will open. <b>Connect it</b> before its travellers lose patience. You can pause at any time and build in peace.", done: () => this.newStation >= 0 && g.s.lines.some((l) => l.stops.includes(this.newStation)) },
      { text: "Your track is <b>single</b>: trains going opposite ways take turns at stations. <b>Tap a line</b> to add a second track where it is busy, to add trains, or to hang on wagons.", button: true },
      { text: `That is all you need. Carry <b>${g.c.target[0]} travellers</b> for your first star. Mind the gap.`, button: true },
    ];
    this.step = from;
    this.show();
  }

  did(what: string) {
    this.did_.add(what);
    if (what === "station" && this.newStation < 0) {
      const g = this.p.g;
      const st = g.s.stations.filter((x) => x.open).sort((a, b) => b.openedAt - a.openedAt)[0];
      if (st) { this.newStation = st.id; if (!this.guide && this.step === 5) this.p.ring([st.id]); }
    }
  }

  /** A one-off tip. Shown once per player. */
  hint(id: string) {
    if (this.p.recording) return;
    if (!TIPS[id] || getProfile().seen["tip-" + id] || this.tips.includes(id) || this.tip === id) return;
    this.tips.push(id);
  }

  private show() {
    const st = this.steps[this.step];
    this.clearMarks();
    if (!st) { this.hide(); return; }
    this.holding = !!st.hold;
    this.p.ring((st.rings ?? []).map((n) => this.id(n)).filter((x) => x >= 0));
    if (!this.guide && this.step === 5 && this.newStation >= 0) this.p.ring([this.newStation]);
    this.liveText = st.live ? st.live() : st.text;
    this.bubble(this.liveText, st.button ? "Got it" : "", this.guide ? (this.step < this.steps.length - 1 ? "Skip the guide" : "") : "Skip the tutorial");
  }

  private bubble(html: string, go: string, skip: string) {
    if (!this.box) { this.box = el("div", "coach"); this.p.root.append(this.box); this.box.addEventListener("click", (e) => this.click(e)); }
    // The buttons come first so that in Toki's small box they can sit beside the text (style.css); elsewhere they show below it.
    this.box.innerHTML = `${go || skip ? `<div class="acts">${skip ? `<button data-c="skip">${skip}</button>` : ""}${go ? `<button class="go" data-c="go">${go}</button>` : ""}</div>` : ""}<div class="say">${html}</div>`;
  }

  private click(e: Event) {
    const b = (e.target as HTMLElement).closest("[data-c]") as HTMLElement | null;
    if (!b) return;
    e.stopPropagation();
    if (this.tip) { this.tip = ""; this.hide(); return; }
    if (b.dataset.c === "skip") { this.finish(); return; }
    this.next();
  }

  private next() {
    const ev = this.steps[this.step]?.event;
    if (ev) sendEvent(ev);
    this.step++;
    if (this.step >= this.steps.length) this.finish();
    else this.show();
  }

  private finish() {
    this.step = -1; this.holding = false;
    if (!this.guide) { getProfile().seen.tutorial = 1; saveProfile(); }
    this.clearMarks(); this.hide();
  }

  private clearMarks() { this.p.ring([]); this.p.pulse(".pulse", false); }
  private hide() { this.box?.remove(); this.box = null; }

  update() {
    const g = this.p.g;
    if (this.step >= 0) {
      const st = this.steps[this.step];
      // The last step of the guide points at the faster speed until it is used.
      if (st.pulse) this.p.pulse(st.pulse, !(st.live && this.p.speed >= 2));
      if (st.live) { const t = st.live(); if (t !== this.liveText && this.box) { this.liveText = t; const d = this.box.querySelector(".say") as HTMLElement | null; if (d) d.innerHTML = t; } }
      if (st.done?.()) this.next();
      return;
    }
    if (g.crossings.length && Object.keys(g.s.flyovers).length === 0) this.hint("cross");
    if (!this.tip && this.tips.length && !this.box) {
      this.tip = this.tips.shift()!;
      getProfile().seen["tip-" + this.tip] = 1; saveProfile();
      this.bubble(TIPS[this.tip], "Got it", "");
    }
  }
}
