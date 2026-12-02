import { expect, test } from "vitest";
import { Bot } from "../src/sim/bot";
import { Game } from "../src/sim/game";
import { STEP, COUNTRIES, TRAINS } from "../src/sim/rules";
import { TRAIN_TYPES } from "../src/sim/types";
import { loadMap } from "./helpers";

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test.each(["ch", "nl", "us", "jp", "in", "de"])("fuzz %s", (cid) => {
  const problems = new Map<string, string>();
  const note = (k: string, m: string) => { if (!problems.has(k)) problems.set(k, m); };
  for (const seed of [1, 2, 3]) {
    const r = rng(seed * 77 + cid.length);
    const g = new Game(loadMap(cid), undefined, { mode: seed === 3 ? "free" : "endless", difficulty: "normal", seed });
    const bot = new Bot(g, 1);
    const wait = new Map<number, number>(), lastPos = new Map<number, string>(), still = new Map<number, number>();
    let next = 10;
    for (let n = 0; n < 30 * 60 * 25 && !g.s.over; n++) {
      const s = g.s;
      if (s.t > next) {
        next = s.t + 3 + r() * 6;
        const before = s.money; let what = "";
        try {
          const open = s.stations.filter(x => x.open);
          const k = r(); what = String(k.toFixed(2));
          if (k < 0.35 && open.length > 2) {
            const m = 2 + Math.floor(r() * 5);
            const pick: number[] = [];
            const pool = open.slice();
            while (pick.length < m && pool.length) pick.push(pool.splice(Math.floor(r() * pool.length), 1)[0].id);
            if (r() < 0.2 && pick.length > 2) pick.push(pick[0]);
            const line = s.lines[Math.floor(r() * s.lines.length)];
            const snap = g.snapshot();
            const pl0 = g.planLine(line.id, pick); const pl1 = pl0.needTunnel ? g.planLine(line.id, pick, true) : pl0;
            const old = line.stops.slice();
            let res = g.setLine(line.id, pick);
            if (!res.ok && res.needTunnel) res = g.setLine(line.id, pick, true);
            if (!g.free && s.money < 0 && snap.money >= 0) note("detail", `${cid} ${seed} old=${old.map(i=>s.stations[i].name)} new=${pick.map(i=>s.stations[i].name)} plan ${JSON.stringify(pl1)} money ${snap.money} -> ${s.money} heavy ${snap.trains.some((t:any)=>t.line===line.id && t.type!=="railcar")} vouchers ${JSON.stringify(snap.vouchers)}`);
          } else if (k < 0.45) { const t = s.trains[Math.floor(r() * s.trains.length)]; if (t) g.removeTrain(t.id); }
          else if (k < 0.6) { const l = s.lines[Math.floor(r() * s.lines.length)]; g.addTrain(l.id, TRAIN_TYPES[Math.floor(r() * 5)]); }
          else if (k < 0.7) { const sg = s.segments[Math.floor(r() * s.segments.length)]; if (sg) g.upgrade(sg.id, r() < 0.7 ? "double" : "tunnel"); }
          else if (k < 0.78) { const c = g.crossings[Math.floor(r() * g.crossings.length)]; if (c) g.flyover(c.key); }
          else if (k < 0.82) { const c = Object.keys(s.flyovers)[0]; if (c) g.removeFlyover(c); }
          else if (k < 0.88) { const sg = s.segments[Math.floor(r() * s.segments.length)]; if (sg) g.demolish(sg.id, r() < 0.5 ? "double" : "track"); }
          else if (k < 0.93) { const t = s.trains[Math.floor(r() * s.trains.length)]; if (t) g.addWagon(t.id); }
          else if (k < 0.96) { const t = s.trains[Math.floor(r() * s.trains.length)]; if (t) g.removeWagon(t.id); }
          else { const st = open[Math.floor(r() * open.length)]; if (st) g.makeHub(st.id); }
          if (!g.free && s.money < 0 && before >= 0) note("moneyact", `${cid} ${seed} k=${what} before ${before} after ${s.money} vouchers ${JSON.stringify(s.vouchers)}`);
        } catch (e: any) { note("throw", `${cid} ${seed} t=${s.t.toFixed(0)} ${e.stack.split("\n").slice(0,3).join("|")}`); break; }
      }
      try { bot.act(); g.step(STEP); } catch (e: any) { note("throw2", `${cid} ${seed} t=${s.t.toFixed(0)} ${e.stack.split("\n").slice(0,4).join("|")}`); break; }
      s.events.length = 0;
      if (n % 15 === 0) {
        if (!g.free && s.money < -0.001) note("money", `${cid} ${seed} t=${s.t.toFixed(0)} money ${s.money}`);
        for (const k of Object.keys(s.locks)) { if (!g.crossings.some(c => c.key === k)) note("lockcross", k); if (!s.trains.some(t => t.id === s.locks[k])) note("lockholder", `${cid} ${seed} t=${s.t.toFixed(0)} ${k} holder ${s.locks[k]} gone`); }
        for (const t of s.trains) {
          const line = s.lines[t.line];
          if (!line || line.stops.length < 2) { note("trainline", `train on empty line ${cid} ${seed}`); continue; }
          if (t.i < 0 || t.i >= line.stops.length) note("idx", `${cid} ${seed} i=${t.i} n=${line.stops.length}`);
          if (t.state === "run" && !g.segById.has(t.seg)) note("seg", `${cid} ${seed} run on missing seg`);
          if (!Number.isFinite(t.pos) || !Number.isFinite(t.speed)) note("nan", `${cid} ${seed}`);
          if (t.pax.length > g.capacity(t)) note("overcap", `${cid} ${seed} t=${s.t.toFixed(0)} pax ${t.pax.length} cap ${g.capacity(t)} type ${t.type}`);
          if (t.type === "freight" && t.pax.length) note("freightpax", "");
          const key = t.state + ":" + t.seg + ":" + t.pos.toFixed(1) + ":" + t.i;
          if (lastPos.get(t.id) === key && t.state !== "dwell") still.set(t.id, (still.get(t.id) ?? 0) + 15 * STEP); else still.set(t.id, 0);
          lastPos.set(t.id, key);
          if ((still.get(t.id) ?? 0) > 150 && !problems.has("dump")) { const sg = g.segById.get(t.seg)!; console.log("types", s.trains.filter(o => o.seg === t.seg).map(o=>o.id+":"+o.type).join(" ")); for (let q = 0; q < 30 * 300; q++) { g.step(STEP); s.events.length = 0; if (q % 900 === 0) console.log("t", s.t.toFixed(1), s.trains.filter(o => o.seg === t.seg).map(o => `${o.id}:${o.state[0]}:${o.from}>${o.to}@${o.pos.toFixed(0)}/${o.waitSince.toFixed(0)}`).join(" ")); } note("dump", JSON.stringify({ me: {id:t.id,type:t.type,state:t.state,from:t.from,to:t.to,i:t.i,line:t.line,waitSince:t.waitSince, now:s.t}, seg: sg, others: s.trains.filter(o => o.seg === t.seg).map(o => ({id:o.id,type:o.type,state:o.state,from:o.from,to:o.to,pos:o.pos,len:g.trainLen(o),line:o.line,stuck:o.stuck})), segpath: g.paths.get(sg.id)!.len, locks: s.locks })); }
          if ((still.get(t.id) ?? 0) > 150) note("stuck", `${cid} ${seed} t=${s.t.toFixed(0)} train ${t.id} ${t.type} ${t.state} seg ${t.seg} pos ${t.pos.toFixed(1)} stuckfor ${still.get(t.id)!.toFixed(0)}`);
        }
        for (const st of s.stations) for (const p of st.waiting) if (!["capital","city","town","village","resort","peak"].includes(p.dest)) note("dest", p.dest);
      }
    }
    JSON.parse(JSON.stringify(g.s));
  }
  console.log(cid, [...problems.entries()].map(([k, v]) => k + ": " + v).join("\n") || "no problems");
}, 300000);
