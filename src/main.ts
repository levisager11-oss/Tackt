import "./style.css";
import { Board, type Start } from "./ui/board";
import { Play } from "./ui/play";
import type { MapData } from "./sim/types";
import { SAVE_VERSION } from "./sim/game";
import { loadRun, saveRun } from "./store";

const app = document.getElementById("app")!;
const maps = import.meta.glob<{ default: MapData }>("./data/maps/*.json");
async function loadMap(id: string): Promise<MapData> {
  const m = await maps[`./data/maps/${id}.json`]();
  return m.default;
}

let board: Board | null = null;
let play: Play | null = null;

function showBoard() {
  play?.destroy(); play = null;
  board?.destroy();
  board = new Board(start);
  app.append(board.root);
}

async function start(s: Start) {
  const map = await loadMap(s.country);
  let resume = s.resume ? loadRun() ?? undefined : undefined;
  if (resume && (resume.state.v !== SAVE_VERSION || resume.state.country !== s.country)) { saveRun(null); resume = undefined; }
  board?.destroy(); board = null;
  play?.destroy();
  play = new Play({
    map, mode: s.mode, difficulty: s.difficulty, seed: s.seed, twist: s.twist, resume,
    onExit: showBoard,
    onAgain: () => { saveRun(null); void start({ ...s, resume: false, seed: s.mode === "daily" ? s.seed : (Math.random() * 2 ** 31) | 0 }); },
  });
  app.append(play.root);
  if (import.meta.env.DEV) (window as unknown as { __play?: Play }).__play = play;
}

// A round saved by an older version of the game can't be continued.
const old = loadRun();
if (old && old.state.v !== SAVE_VERSION) saveRun(null);

const params = new URLSearchParams(location.search);
// ?record=1: the game plays itself for a promo video (record.ts). Everyone else gets the game.
if (params.get("record") === "1") void import("./record").then((r) => r.record(params, { app, loadMap }));
else showBoard();
// For trying things out while developing: a computer player.
if (import.meta.env.DEV) void import("./sim/bot").then((m) => { (window as unknown as { __Bot?: unknown }).__Bot = m.Bot; });
window.addEventListener("pagehide", () => play?.save());
