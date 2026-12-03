// The guided first round in Switzerland, and the one-off tips that explain new things when they first appear.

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
};

interface Step { text: string; rings?: string[]; pulse?: string; hold?: boolean; button?: boolean; done?: () => boolean }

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

  wantsIntro(): boolean {
    const s = this.p.g.s;
    return s.country === "ch" && s.mode === "campaign" && !getProfile().seen.tutorial;
  }

  private id(name: string): number { return this.p.g.s.stations.find((x) => x.name === name)?.id ?? -1; }

  start() {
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
      { text: "That is all you need. Carry <b>250 travellers</b> for your first star. Mind the gap.", button: true },
    ];
    this.step = 0;
    this.show();
  }

  did(what: string) {
    this.did_.add(what);
    if (what === "station" && this.newStation < 0) {
      const g = this.p.g;
      const st = g.s.stations.filter((x) => x.open).sort((a, b) => b.openedAt - a.openedAt)[0];
      if (st) { this.newStation = st.id; if (this.step === 5) this.p.ring([st.id]); }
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
    if (this.step === 5 && this.newStation >= 0) this.p.ring([this.newStation]);
    this.bubble(st.text, st.button ? "Got it" : "", "Skip the tutorial");
  }

  private bubble(html: string, go: string, skip: string) {
    if (!this.box) { this.box = el("div", "coach"); this.p.root.append(this.box); this.box.addEventListener("click", (e) => this.click(e)); }
    this.box.innerHTML = `<div>${html}</div>${go || skip ? `<div class="acts">${skip ? `<button data-c="skip">${skip}</button>` : ""}${go ? `<button class="go" data-c="go">${go}</button>` : ""}</div>` : ""}`;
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
    this.step++;
    if (this.step >= this.steps.length) this.finish();
    else this.show();
  }

  private finish() {
    this.step = -1; this.holding = false;
    getProfile().seen.tutorial = 1; saveProfile();
    sendEvent("tutorial-done");
    this.clearMarks(); this.hide();
  }

  private clearMarks() { this.p.ring([]); this.p.pulse(".pulse", false); }
  private hide() { this.box?.remove(); this.box = null; }

  update() {
    const g = this.p.g;
    if (this.step >= 0) {
      const st = this.steps[this.step];
      if (st.pulse) this.p.pulse(st.pulse, true);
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
