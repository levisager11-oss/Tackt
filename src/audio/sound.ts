// The sound of the network. Every departure and arrival plays a note, put on a steady beat,
// so a busy network turns into music. Everything is made on the spot: no sound files.

import type { Country } from "../sim/rules";

type Ui = "tap" | "build" | "error" | "coin" | "card" | "star" | "warn" | "over" | "station" | "day" | "unlock" | "undo";

export class Sound {
  private ac: AudioContext | null = null;
  private out!: GainNode;
  private musicBus!: GainNode;
  private fxBus!: GainNode;
  private slots = new Map<number, number>();
  sound = true;
  music = true;
  private scale = [0, 2, 4, 7, 9];
  private root = 57;
  private readonly beat = 60 / 104 / 2;

  /** Browsers only allow sound after a tap: call this from one. */
  wake() {
    if (!this.ac) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        const ac = (this.ac = new AC());
        this.out = ac.createGain(); this.out.gain.value = 0.9;
        const comp = ac.createDynamicsCompressor();
        this.out.connect(comp); comp.connect(ac.destination);
        this.musicBus = ac.createGain(); this.musicBus.gain.value = 0.5;
        this.fxBus = ac.createGain(); this.fxBus.gain.value = 0.5;
        // A soft echo gives the notes a station-hall air.
        const delay = ac.createDelay(1); delay.delayTime.value = this.beat * 3;
        const fb = ac.createGain(); fb.gain.value = 0.28;
        const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1800;
        this.musicBus.connect(this.out);
        this.musicBus.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(this.out);
        this.fxBus.connect(this.out);
      } catch { this.ac = null; }
    }
    if (this.ac && this.ac.state === "suspended") void this.ac.resume().catch(() => undefined);
  }

  sleep() { if (this.ac && this.ac.state === "running") void this.ac.suspend().catch(() => undefined); }

  setCountry(c: Country) { this.scale = c.scale; this.root = c.root; }

  private tone(bus: GainNode, freq: number, at: number, len: number, vol: number, type: OscillatorType, slide = 0) {
    const ac = this.ac!;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(bus);
    o.start(at); o.stop(at + len + 0.05);
  }

  private hz(step: number) {
    const n = this.scale.length;
    const oct = Math.floor(step / n), deg = ((step % n) + n) % n;
    return 440 * Math.pow(2, (this.root + this.scale[deg] + 12 * oct - 69) / 12);
  }

  /** A train left (or reached) a station on a line. */
  note(kind: "depart" | "arrive", line: number, station: number, fast: boolean) {
    if (!this.ac || !this.music || this.ac.state !== "running") return;
    const ac = this.ac;
    // The next free place on the beat: at most three notes sound together.
    let slot = Math.ceil((ac.currentTime + 0.02) / this.beat);
    for (let i = 0; i < 4 && (this.slots.get(slot) ?? 0) >= 3; i++) slot++;
    if ((this.slots.get(slot) ?? 0) >= 3) return;
    this.slots.set(slot, (this.slots.get(slot) ?? 0) + 1);
    if (this.slots.size > 64) for (const k of this.slots.keys()) if (k < slot - 8) this.slots.delete(k);
    const at = slot * this.beat;
    const n = this.scale.length;
    const step = ((station * 3 + line * 2) % (n * 2)) + (kind === "depart" ? 0 : -n) + (fast ? n : 0);
    if (kind === "depart") {
      this.tone(this.musicBus, this.hz(step), at, 0.42, 0.16, "triangle");
      this.tone(this.musicBus, this.hz(step) * 2, at, 0.18, 0.035, "sine");
    } else this.tone(this.musicBus, this.hz(step), at, 0.7, 0.11, "sine");
  }

  ui(kind: Ui) {
    if (!this.ac || !this.sound || this.ac.state !== "running") return;
    const t = this.ac.currentTime + 0.005, b = this.fxBus;
    const h = (s: number) => this.hz(s);
    switch (kind) {
      case "tap": this.tone(b, 880, t, 0.05, 0.08, "sine"); break;
      case "build": this.tone(b, h(0), t, 0.12, 0.14, "triangle"); this.tone(b, h(2), t + 0.07, 0.16, 0.14, "triangle"); break;
      case "undo": this.tone(b, h(2), t, 0.1, 0.12, "triangle"); this.tone(b, h(0), t + 0.07, 0.14, 0.12, "triangle"); break;
      case "error": this.tone(b, 170, t, 0.16, 0.16, "square", 0.8); break;
      case "coin": this.tone(b, h(7), t, 0.08, 0.1, "sine"); this.tone(b, h(9), t + 0.06, 0.2, 0.1, "sine"); break;
      case "card": [0, 2, 4].forEach((s, i) => this.tone(b, h(s + 5), t + i * 0.07, 0.3, 0.12, "triangle")); break;
      case "unlock": [0, 2, 4, 5].forEach((s, i) => this.tone(b, h(s + 5), t + i * 0.09, 0.35, 0.12, "triangle")); break;
      case "star": [0, 2, 4, 7].forEach((s, i) => this.tone(b, h(s + 5), t + i * 0.11, 0.6, 0.15, "triangle")); break;
      case "station": this.tone(b, h(4), t, 0.5, 0.13, "sine"); this.tone(b, h(7), t + 0.16, 0.7, 0.13, "sine"); break;
      case "day": this.tone(b, h(2), t, 0.9, 0.12, "sine"); this.tone(b, h(-1), t + 0.3, 1.2, 0.12, "sine"); break;
      case "warn": this.tone(b, 620, t, 0.12, 0.13, "square"); this.tone(b, 620, t + 0.2, 0.12, 0.13, "square"); break;
      case "over": [4, 2, 1, -2].forEach((s, i) => this.tone(b, h(s), t + i * 0.22, 0.8, 0.15, "triangle")); break;
    }
  }
}

export const sound = new Sound();
