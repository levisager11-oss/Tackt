import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { ACHIEVEMENTS } from "../src/achievements";
import { Bot } from "../src/sim/bot";
import { Game } from "../src/sim/game";
import { buildNetwork, networkOf, readNetwork } from "../src/sim/network";
import { CARDS, COUNTRIES, DAILY_DAYS, DAY, FERRY, GUIDE, GUIDE_TARGET, STEP, TWISTS } from "../src/sim/rules";
import { loadMap, play } from "./helpers";

const id = (g: Game, name: string) => g.s.stations.find((x) => x.name === name)!.id;
const fresh = (c = "ch", o: Partial<{ mode: any; difficulty: any; seed: number; twist: string }> = {}) =>
  new Game(loadMap(c), undefined, { mode: "endless", difficulty: "normal", seed: 7, ...o });
const openAll = (g: Game) => { for (const st of g.s.stations) st.open = true; g.rebuild(); };

describe("maps", () => {
  test.each(COUNTRIES.map((c) => c.id))("%s has its start stations, enough places and no two on top of each other", (c) => {
    const m = loadMap(c);
    const def = COUNTRIES.find((x) => x.id === c)!;
    for (const name of m.start) expect(m.stations.some((s) => s.name === name)).toBe(true);
    expect(new Set(m.start.map((n) => m.stations.find((s) => s.name === n)!.kind)).size).toBeGreaterThanOrEqual(2);
    expect(m.stations.length).toBeGreaterThanOrEqual(def.maxStations);
    expect(m.stations.filter((s) => s.kind === "capital").length).toBe(1);
    for (const a of m.stations) for (const b of m.stations) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30);
    expect(new Set(m.stations.map((s) => s.name)).size).toBe(m.stations.length);
  });
});

describe("rules of building", () => {
  test("a line needs open stations and calls at each once", () => {
    const g = fresh();
    const z = id(g, "Zurich"), o = id(g, "Olten"), l = id(g, "Lucerne");
    expect(g.setLine(0, [z, id(g, "Geneva")]).ok).toBe(false); // not open yet
    expect(g.setLine(0, [z, o, z, l]).ok).toBe(false);
    expect(g.setLine(0, [z]).ok).toBe(false);
    expect(g.setLine(0, [z, o, l]).ok).toBe(true);
    expect(g.s.segments.length).toBe(2);
    expect(g.setLine(0, [z, o, l, z]).ok).toBe(true); // a circle
    expect(g.isLoop(g.s.lines[0])).toBe(true);
    expect(g.setLine(0, []).ok).toBe(true);
    expect(g.s.segments.length).toBe(0); // plain track goes when no line uses it
  });

  test("steep track is for railcars; other trains need a tunnel", () => {
    const g = fresh();
    openAll(g);
    g.s.money = 5000; g.s.unlocked.railcar = true;
    const chur = id(g, "Chur"), davos = id(g, "Davos");
    expect(g.setLine(0, [chur, davos]).ok).toBe(true);
    expect(g.lineSteep(g.s.lines[0])).toBe(true);
    expect(g.addTrain(0, "regio").ok).toBe(false);
    expect(g.addTrain(0, "railcar").ok).toBe(true);
    // A line that already runs Regio trains can only go up with a tunnel.
    const z = id(g, "Zurich"), o = id(g, "Olten"), and = id(g, "Andermatt"), luc = id(g, "Lucerne");
    g.setLine(1, [z, o, luc]); g.addTrain(1, "regio");
    const plain = g.setLine(1, [z, o, luc, and]);
    expect(plain.ok).toBe(false); expect(plain.needTunnel).toBe(true);
    const before = g.s.money;
    expect(g.setLine(1, [z, o, luc, and], true).ok).toBe(true);
    expect(g.s.money).toBeLessThan(before);
    expect(g.lineSteep(g.s.lines[1])).toBe(false);
  });

  test("water needs a bridge, which costs money and stays", () => {
    const g = fresh("nl");
    openAll(g);
    g.s.money = 0;
    const texel = id(g, "Texel"), alk = id(g, "Alkmaar");
    expect(g.setLine(0, [alk, texel]).ok).toBe(false);
    g.s.money = 5000;
    const r = g.setLine(0, [alk, texel]);
    expect(r.ok).toBe(true); expect(r.cost).toBeGreaterThan(0);
    g.setLine(0, []);
    expect(g.s.segments.length).toBe(1); // the bridge stays
    const m = g.s.money;
    expect(g.demolish(g.s.segments[0].id, "track").ok).toBe(true);
    expect(g.s.money).toBeGreaterThan(m); // half comes back
  });

  test("double track, wagons, hubs and lines cost what they say", () => {
    const g = fresh();
    const z = id(g, "Zurich"), o = id(g, "Olten");
    g.setLine(0, [z, o]);
    const seg = g.s.segments[0];
    let m = g.s.money;
    const pd = g.price("double", seg);
    expect(g.upgrade(seg.id, "double").ok).toBe(true);
    expect(g.s.money).toBe(m - pd);
    expect(g.addTrain(0, "regio").ok).toBe(true); // from the depot: free
    expect(g.s.money).toBe(m - pd);
    m = g.s.money;
    expect(g.addWagon(g.s.trains[0].id).ok).toBe(true);
    expect(g.s.money).toBe(m - g.price("wagon"));
    g.s.money = 10;
    expect(g.buyLine().ok).toBe(false);
    expect(g.makeHub(o).ok).toBe(false);
    g.s.money = 1000;
    expect(g.makeHub(o).ok).toBe(true);
    expect(g.isHub(g.s.stations[o])).toBe(true);
    expect(g.buyLine().ok).toBe(true);
    expect(g.s.lines.length).toBe(4);
  });

  test("undo: loading a snapshot puts everything back", () => {
    const g = fresh();
    const z = id(g, "Zurich"), o = id(g, "Olten"), l = id(g, "Lucerne");
    g.setLine(0, [z, o]);
    const snap = g.snapshot();
    g.setLine(0, [z, o, l]); g.addTrain(0, "regio"); g.upgrade(g.s.segments[0].id, "double");
    g.load(snap);
    expect(JSON.stringify(g.snapshot())).toBe(JSON.stringify(snap));
    expect(g.paths.size).toBe(1);
  });
});

describe("found by review", () => {
  test("building a line costs exactly what its plan said, and never more than there is", () => {
    for (const c of ["ch", "it", "jp", "us"]) {
      const g = fresh(c);
      openAll(g);
      let rnd = 12345;
      const r = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const ids = g.s.stations.map((x) => x.id);
      for (let n = 0; n < 150; n++) {
        const stops: number[] = [];
        while (stops.length < 4) { const x = ids[Math.floor(r() * ids.length)]; if (!stops.includes(x)) stops.push(x); }
        g.s.money = Math.floor(r() * 900);
        const plan = g.planLine(n % 3, stops);
        const before = g.s.money;
        const res = g.setLine(n % 3, stops);
        expect(res.ok).toBe(plan.ok);
        if (res.ok) expect(before - g.s.money).toBe(plan.cost);
        expect(g.s.money).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("one tunnel voucher pays for one tunnel, not for all of them", () => {
    const g = fresh();
    openAll(g);
    g.s.money = 5000; g.s.vouchers.tunnel = 1;
    const z = id(g, "Zurich"), zer = id(g, "Zermatt"), bern = id(g, "Bern"), o = id(g, "Olten");
    g.setLine(0, [z, o]); g.addTrain(0, "regio");
    const plan = g.planLine(0, [o, z, zer, bern], true);
    expect(plan.ok).toBe(true); expect(plan.cost).toBeGreaterThan(0);
    g.s.money = plan.cost! - 5;
    expect(g.setLine(0, [o, z, zer, bern], true).ok).toBe(false);
    g.s.money = plan.cost!;
    expect(g.setLine(0, [o, z, zer, bern], true).ok).toBe(true);
    expect(g.s.money).toBe(0);
    expect(g.s.vouchers.tunnel).toBe(0);
  });

  test("a traveller set down where they wanted to go has arrived", () => {
    const g = fresh();
    const z = id(g, "Zurich"), l = id(g, "Lucerne");
    g.s.nextStationAt = 1e9;
    g.setLine(0, [z, l]); g.addTrain(0, "regio");
    const t = g.s.trains[0];
    // On the way to Lucerne (a town) with someone who wants a town.
    for (let i = 0; i < 3000 && !(t.state === "run" && t.to === l); i++) g.step(STEP);
    t.pax.push({ dest: "town", wait: 3, patience: 60, late: false, from: z });
    const before = g.s.stats.delivered;
    g.removeTrain(t.id);
    expect(g.s.stats.delivered).toBe(before + t.pax.filter((p) => p.dest === "town").length);
    expect(g.s.stations[l].waiting.some((p) => p.dest === "town")).toBe(false);
  });

  test("changing a line leaves a train standing at its station", () => {
    const g = fresh();
    openAll(g);
    const z = id(g, "Zurich"), o = id(g, "Olten"), l = id(g, "Lucerne"), zug = id(g, "Zug");
    g.s.nextStationAt = 1e9;
    g.setLine(0, [z, o, l]); g.addTrain(0, "regio");
    const t = g.s.trains[0];
    for (let i = 0; i < 6000 && !(t.state === "dwell" && g.s.lines[0].stops[t.i] === o); i++) g.step(STEP);
    expect(g.s.lines[0].stops[t.i]).toBe(o);
    g.setLine(0, [zug, z, o, l]);
    expect(g.s.lines[0].stops[t.i]).toBe(o);
    g.setLine(0, [zug, z, l]); // its station leaves the line: it goes to the nearest stop
    expect(g.s.lines[0].stops.includes(g.s.lines[0].stops[t.i])).toBe(true);
    for (let i = 0; i < 3000; i++) g.step(STEP);
    expect(t.state === "run" || t.state === "dwell" || t.state === "wait").toBe(true);
    expect(g.s.stats.delivered).toBeGreaterThan(0);
  });

  test("where freight has right of way, passenger trains still get their turn", () => {
    const g = fresh("us");
    openAll(g);
    g.s.money = 99999; g.s.unlocked.freight = true; g.s.nextStationAt = 1e9; g.s.depot.freight = 6; g.s.depot.regio = 4;
    const a = id(g, "Chicago"), b = id(g, "Detroit"), port = id(g, "Duluth Port");
    g.setLine(0, [a, b]); g.setLine(1, [port, a, b]);
    for (let i = 0; i < 2; i++) g.addTrain(0, "regio");
    for (let i = 0; i < 5; i++) g.addTrain(1, "freight");
    let longest = 0;
    for (let i = 0; i < 30 * 600; i++) {
      if (g.s.offer) g.pick(0);
      g.step(STEP); g.s.events.length = 0;
      for (const t of g.s.trains) if (t.type === "regio" && t.state === "wait") longest = Math.max(longest, g.s.t - t.waitSince);
    }
    expect(longest).toBeLessThan(90);
  });
});

describe("rules of running", () => {
  test("travellers reach the kind of place they want, changing trains on the way", () => {
    const g = fresh();
    const z = id(g, "Zurich"), o = id(g, "Olten"), l = id(g, "Lucerne");
    g.setLine(0, [z, o]); g.setLine(1, [o, l]);
    g.addTrain(0, "regio"); g.addTrain(1, "regio");
    g.s.nextStationAt = 1e9;
    for (let i = 0; i < 30 * 240; i++) { g.step(STEP); g.s.events.length = 0; }
    expect(g.s.stats.delivered).toBeGreaterThan(15);
    expect(g.punctuality()).toBeGreaterThan(0.8);
  });

  test("on single track only one direction runs at a time; on double track both do", () => {
    for (const double of [false, true]) {
      const g = fresh();
      const z = id(g, "Zurich"), o = id(g, "Olten");
      g.s.depot.regio = 6; g.s.nextStationAt = 1e9;
      g.setLine(0, [z, o]);
      if (double) { g.s.money = 9999; g.upgrade(g.s.segments[0].id, "double"); }
      for (let i = 0; i < 4; i++) g.addTrain(0, "regio");
      let both = 0;
      for (let i = 0; i < 30 * 200; i++) {
        g.step(STEP); g.s.events.length = 0;
        const run = g.s.trains.filter((t) => t.state === "run");
        if (new Set(run.map((t) => t.from)).size > 1) both++;
      }
      double ? expect(both).toBeGreaterThan(0) : expect(both).toBe(0);
    }
  });

  test("trains keep their distance and nobody waits for ever, even at crossings", () => {
    const g = play("nl", { seed: 5 }, 14 * 60);
    expect(g.s.t).toBeGreaterThan(200);
    const again = new Game(loadMap("nl"), undefined, { mode: "endless", difficulty: "normal", seed: 5 });
    const bot = new Bot(again);
    let longest = 0;
    while (!again.s.over && again.s.t < 12 * 60) {
      bot.act(); again.step(STEP); again.s.events.length = 0;
      for (const t of again.s.trains) {
        if (t.state === "wait") longest = Math.max(longest, again.s.t - t.waitSince);
        expect(Number.isFinite(t.pos)).toBe(true);
        expect(t.stuck).toBeLessThan(40);
      }
      const groups = new Map<string, typeof again.s.trains>();
      for (const t of again.s.trains) if (t.state === "run") { const k = t.seg + ":" + t.from; groups.set(k, [...(groups.get(k) ?? []), t]); }
      for (const list of groups.values()) {
        const sorted = list.slice().sort((a, b) => a.pos - b.pos);
        for (let i = 1; i < sorted.length; i++) expect(sorted[i].pos - again.trainLen(sorted[i]) - sorted[i - 1].pos).toBeGreaterThan(-1.5);
      }
    }
    expect(longest).toBeLessThan(90);
  });

  test("the same seed gives the same round", () => {
    const a = play("it", { seed: 11 }, 6 * 60), b = play("it", { seed: 11 }, 6 * 60);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
    const c = play("it", { seed: 12 }, 6 * 60);
    expect(JSON.stringify(c.s)).not.toBe(JSON.stringify(a.s));
  });

  test("a saved round carries on exactly where it was", () => {
    const g = play("gb", { seed: 3 }, 5 * 60);
    const copy = new Game(loadMap("gb"), JSON.parse(JSON.stringify(g.s)));
    for (const x of [g, copy]) for (let i = 0; i < 30 * 60; i++) { if (x.s.offer) x.pick(0); x.step(STEP); x.s.events.length = 0; }
    expect(JSON.stringify(copy.s)).toBe(JSON.stringify(g.s));
  });

  test("satisfaction ends a round when nobody is carried, but not in free build", () => {
    const g = fresh();
    let n = 0;
    while (!g.s.over && n++ < 30 * 60 * 30) { if (g.s.offer) g.pick(0); g.step(STEP); g.s.events.length = 0; }
    expect(g.s.over).toBe(true);
    expect(g.s.satisfaction).toBe(0);
    const f = fresh("ch", { mode: "free" });
    for (let i = 0; i < 30 * 60 * 6; i++) f.step(STEP);
    expect(f.s.over).toBe(false);
    expect(f.s.satisfaction).toBe(100);
    expect(f.price("hsr")).toBe(0);
  });

  test("the campaign gives stars at its targets and ends at three", () => {
    const g = play("ch", { seed: 1, mode: "campaign", difficulty: "easy" }, 60 * 60);
    expect(g.s.won).toBeGreaterThanOrEqual(1);
    if (g.s.won === 3) expect(g.s.stats.delivered).toBeGreaterThanOrEqual(COUNTRIES[0].target[2]);
  });

  test("the daily challenge lasts its days and every twist works", () => {
    for (const tw of TWISTS) {
      const g = play("fr", { seed: 99, mode: "daily", twist: tw.id }, 60 * 60);
      expect(g.s.over).toBe(true);
      expect(g.s.t).toBeLessThanOrEqual(DAILY_DAYS * DAY + 1);
    }
    const g = fresh("ch", { twist: "regio-only" });
    expect(g.s.unlocked.express).toBe(false);
    const t = fresh("ch", { twist: "single-track" });
    t.setLine(0, [id(t, "Zurich"), id(t, "Olten")]);
    expect(t.upgrade(t.s.segments[0].id, "double").ok).toBe(false);
  });

  test("every card can be picked", () => {
    for (const c of CARDS) {
      const g = fresh();
      g.s.offer = [c.id];
      expect(g.pick(0).ok).toBe(true);
      expect(g.s.offer).toBe(null);
    }
  });
});

describe("every country plays", () => {
  test.each(COUNTRIES.map((c) => c.id))("%s: the computer player gets through ten minutes on Easy", (c) => {
    const g = play(c, { seed: 4, difficulty: "easy" }, 10 * 60);
    expect(g.s.stats.delivered).toBeGreaterThan(60);
  });
});

describe("Toki", () => {
  const toki = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "toki.json"), "utf8"));
  test("toki.json lists the same achievements as the game", () => {
    expect(toki.achievements.map((a: any) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
    for (const a of toki.achievements) {
      expect(a.id).toMatch(/^[a-z0-9._-]{1,32}$/);
      expect(a.name.length).toBeLessThanOrEqual(40); expect(a.name_de.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120); expect(a.description_de.length).toBeLessThanOrEqual(120);
      expect(a.description_de).not.toContain("ß");
    }
    expect(toki.achievements.length).toBeLessThanOrEqual(30);
  });
  test("toki.json has a list for every region, the daily challenge and campaign stars", () => {
    const ids = toki.boards.map((b: any) => b.id).filter(Boolean);
    expect(new Set(ids)).toEqual(new Set([...new Set(COUNTRIES.map((c) => c.region)), "daily", "stars"]));
    expect(ids.length).toBeLessThanOrEqual(10);
    // Only the daily challenge is ranked day by day on Toki ("Today").
    expect(toki.boards.filter((b: any) => b.day_list).map((b: any) => b.id)).toEqual(["daily"]);
  });
});

describe("new in 2.0", () => {
  const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds && !g.s.over; t += STEP) { g.step(STEP); g.s.events.length = 0; } };

  test("the guided first line: stations open in order, no gifts, nothing to lose, done at its target", () => {
    const g = new Game(loadMap(GUIDE.id), undefined, { mode: "guide", difficulty: "normal", seed: 1 });
    expect(g.c).toBe(GUIDE);
    expect(g.s.stations.filter((x) => x.open).map((x) => x.name)).toEqual(["Luxembourg", "Mersch"]);
    expect(g.s.stations.some((x) => x.waiting.length > 0)).toBe(true); // someone to carry at once
    expect(g.setLine(0, [id(g, "Luxembourg"), id(g, "Mersch")]).ok).toBe(true);
    expect(g.addTrain(0, "regio").ok).toBe(true);
    run(g, 60);
    expect(g.s.stations.find((x) => x.open && !["Luxembourg", "Mersch"].includes(x.name))?.name).toBe(GUIDE.order![0]);
    run(g, 300);
    expect(g.s.over).toBe(true); expect(g.s.won).toBe(1);
    expect(g.s.stats.delivered).toBeGreaterThanOrEqual(GUIDE_TARGET);
    expect(g.s.offer).toBe(null);
    // Nobody carried: still no way to lose.
    const idle = new Game(loadMap(GUIDE.id), undefined, { mode: "guide", difficulty: "normal", seed: 1 });
    run(idle, 600);
    expect(idle.s.satisfaction).toBeGreaterThan(0);
    expect(idle.s.won).toBe(0);
  });

  test("Norway: water is crossed by a cheap, slow ferry; a bridge replaces it at its full price", () => {
    const g = fresh("no");
    openAll(g);
    g.s.money = 5000;
    const a = id(g, "Fredrikstad"), b = id(g, "Tønsberg");
    const before = g.s.money;
    expect(g.setLine(0, [a, b]).ok).toBe(true);
    const seg = g.s.segments[0], path = g.paths.get(seg.id)!;
    expect(path.water).toBeGreaterThan(0);
    expect(seg.ferry).toBe(true);
    const bridge = g.price("bridge", seg);
    expect(before - g.s.money).toBeLessThan(bridge * FERRY.cost + 10);
    expect(g.s.stats.bridges).toBe(0);
    const slow = g.segTime("regio", seg);
    expect(slow).toBeGreaterThan(path.len / 30 + 0.5);
    g.addTrain(0, "regio");
    run(g, 60);
    expect(g.s.stats.ferries).toBeGreaterThan(0);
    const m = g.s.money;
    expect(g.upgrade(seg.id, "bridge").ok).toBe(true);
    expect(m - g.s.money).toBe(bridge);
    expect(seg.ferry).toBeFalsy();
    expect(g.segTime("regio", seg)).toBeLessThan(slow);
    expect(g.s.stats.bridges).toBe(1);
  });

  test("Java: no tunnel goes through a volcano, but railcars climb it", () => {
    const g = fresh("jv");
    openAll(g);
    g.s.money = 9000;
    const m = loadMap("jv");
    expect(m.volcanoes?.length).toBeGreaterThan(0);
    // Find a pair of stations whose track runs over a volcano.
    let pair: [number, number] | null = null;
    for (const a of g.s.stations) for (const b of g.s.stations) {
      if (pair || a.id >= b.id || a.kind === "cargo" || b.kind === "cargo") continue;
      if (g.planLine(0, [a.id, b.id]).lay?.[0].path.volcano) pair = [a.id, b.id];
    }
    expect(pair).not.toBe(null);
    const [a, b] = pair!;
    g.setLine(1, [a, b]);
    expect(g.addTrain(1, "regio").ok).toBe(false);
    expect(g.upgrade(g.s.segments[0].id, "tunnel").ok).toBe(false);
    expect(g.addTrain(1, "railcar").ok).toBe(true);
    // A line already running Regios can't be taken over a volcano by tunnel.
    const other = g.s.stations.find((x) => x.open && x.kind !== "cargo" && x.id !== a && x.id !== b && !g.planLine(2, [a, x.id]).needTunnel)!;
    g.setLine(2, [other.id, a]); g.addTrain(2, "regio");
    const r = g.setLine(2, [other.id, a, b], true);
    expect(r.ok).toBe(false); expect(r.why).toMatch(/volcano/);
  });

  test("Argentina: the autumn harvest; Norway: snow slows trains in winter", () => {
    const ar = fresh("ar");
    const season = (g: Game, s: string) => { for (let d = 0; d < 12; d++) { g.s.day = d; if (g.season === s) return; } };
    season(ar, "autumn"); expect(ar.harvest).toBe(true);
    season(ar, "spring"); expect(ar.harvest).toBe(false);
    const no = fresh("no");
    openAll(no);
    no.setLine(0, [id(no, "Oslo"), id(no, "Drammen")]);
    const seg = no.s.segments[0];
    season(no, "summer"); const summer = no.segTime("regio", seg);
    season(no, "winter"); expect(no.segTime("regio", seg)).toBeGreaterThan(summer);
  });

  test("a shared network opens as the same network, and nonsense in it is left out", () => {
    const g = play("de", { seed: 3, mode: "endless" }, 12 * 60);
    const data = networkOf(g);
    const text = JSON.stringify(data);
    expect(text.length).toBeLessThan(100000);
    const copy = buildNetwork(loadMap("de"), readNetwork(text)!, 9);
    expect(copy.s.mode).toBe("free");
    expect(networkOf(copy).ln).toEqual(data.ln);
    expect(networkOf(copy).seg.length).toBe(data.seg.length);
    expect(copy.s.trains.length).toBe(data.tr.length);
    expect(readNetwork("not json")).toBe(null);
    expect(readNetwork(JSON.stringify({ ...data, c: "atlantis" }))).toBe(null);
    const bad = { ...data, st: [...data.st, "Nowhere"], seg: [...data.seg, ["Nowhere", "Berlin", 0, 7]], ln: [...data.ln, [99, ["Berlin", "Nowhere"]], [0, ["Berlin", "Berlin", "Berlin"]]], tr: [...data.tr, [42, "rocket", 9]] };
    const odd = buildNetwork(loadMap("de"), readNetwork(JSON.stringify(bad))!, 9);
    expect(odd.s.lines.length).toBeLessThanOrEqual(8);
    expect(odd.s.trains.length).toBe(data.tr.length);
    for (let i = 0; i < 600; i++) { odd.step(STEP); odd.s.events.length = 0; }
  });

  test("a round saved by 1.0 still loads", () => {
    const g = play("ch", { seed: 2 }, 300);
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.stats.ferries;
    const again = new Game(loadMap("ch"), old);
    expect(again.s.stats.ferries).toBe(0);
    for (let i = 0; i < 300; i++) again.step(STEP);
    expect(again.s.stats.delivered).toBeGreaterThanOrEqual(g.s.stats.delivered);
  });
});
