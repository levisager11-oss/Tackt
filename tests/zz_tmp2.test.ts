import { test } from "vitest";
import { Game } from "../src/sim/game";
import { STEP } from "../src/sim/rules";
import { loadMap } from "./helpers";
const id = (g: Game, n: string) => g.s.stations.find(x => x.name === n)!.id;
test("free mode costs nothing", () => {
  for (const cid of ["ch","nl","jp","au"]) {
    const g = new Game(loadMap(cid), undefined, { mode: "free", difficulty: "normal", seed: 7 });
    for (const st of g.s.stations) st.open = true; g.rebuild();
    const m0 = g.s.money;
    const S = g.s.stations;
    for (let k = 0; k < 60; k++) { const a = S[(k*5)%S.length], b = S[(k*11+3)%S.length]; if (a.id===b.id) continue; let r = g.setLine(k%3, [a.id,b.id]); if (!r.ok && r.needTunnel) r = g.setLine(k%3,[a.id,b.id],true); g.addTrain(k%3,"regio"); }
    for (const sg of g.s.segments.slice()) { g.upgrade(sg.id,"double"); g.upgrade(sg.id,"tunnel"); }
    for (const c of g.crossings.slice()) g.flyover(c.key);
    for (const st of S) g.makeHub(st.id);
    g.buyLine();
    for (const t of g.s.trains.slice(0,5)) { g.addWagon(t.id); }
    console.log(cid, "money", m0, "->", g.s.money, "spent", g.s.stats.spent, "earned", g.s.stats.earned);
    for (let i = 0; i < 30*300; i++) { g.step(STEP); g.s.events.length = 0; }
    console.log(cid, "after run", g.s.money, g.s.satisfaction.toFixed(0), g.s.stats.delivered);
  }
});
