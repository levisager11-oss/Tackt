// Not a test: prints how the computer player does in each country. Run with
//   npx vitest run --config vitest.balance.ts
import { test } from "vitest";
import { play } from "./helpers";
import { COUNTRIES } from "../src/sim/rules";

test("balance", () => {
  const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
  for (const c of COUNTRIES) {
    if (only.length && !only.includes(c.id)) continue;
    const rows: string[] = [];
    for (const seed of [1, 2, 3]) {
      const t0 = Date.now();
      const g = play(c.id, { seed, mode: "endless", difficulty: (process.env.DIFF as any) ?? "normal" }, 60 * 60);
      const st = g.s.stats;
      rows.push(`seed ${seed}: ${(g.s.t / 60).toFixed(1)} min (day ${g.s.day}) delivered ${st.delivered} on time ${(g.punctuality() * 100).toFixed(0)}% score ${g.score()} money ${Math.round(g.s.money)} earned ${Math.round(st.earned)} crates ${st.crates} stations ${g.s.stations.filter((x) => x.open).length} trains ${g.s.trains.length} lines ${g.s.lines.filter((l) => l.stops.length > 1).length} [${Date.now() - t0} ms]`);
    }
    console.log(c.id + " target " + c.target.join("/") + "\n  " + rows.join("\n  "));
  }
});
