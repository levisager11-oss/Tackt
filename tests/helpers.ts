import fs from "node:fs";
import path from "node:path";
import { Bot } from "../src/sim/bot";
import { Game, type NewGame } from "../src/sim/game";
import { STEP } from "../src/sim/rules";
import type { MapData } from "../src/sim/types";

export function loadMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "data", "maps", id + ".json"), "utf8"));
}

/** Lets the computer player play a round for up to `seconds` of game time. */
export function play(id: string, opts: Partial<NewGame> = {}, seconds = 3600, skill = 1) {
  const g = new Game(loadMap(id), undefined, { mode: "endless", difficulty: "normal", seed: 1, ...opts });
  const bot = new Bot(g, skill);
  let n = 0;
  while (!g.s.over && g.s.t < seconds) {
    bot.act();
    g.step(STEP);
    g.s.events.length = 0;
    if (++n > 5e6) throw new Error("round does not end");
  }
  return g;
}
