import "./style.css";
import { Board, fetchNetwork, type Start } from "./ui/board";
import { Play } from "./ui/play";
import type { MapData } from "./sim/types";
import { SAVE_VERSION } from "./sim/game";
import { buildNetwork } from "./sim/network";
import { getProfile, loadRun, saveRun, sendStars, totalStars } from "./store";
import { onCreation } from "./toki";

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
  const { net } = s;
  play = new Play({
    map, mode: s.mode, difficulty: s.difficulty, seed: s.seed, twist: s.twist, resume,
    game: net && !resume ? buildNetwork(map, net.data, s.seed) : undefined,
    net: net ? { id: net.id, name: net.name, by: net.by, mine: net.mine } : undefined,
    onExit: showBoard,
    // The guided first line is never saved, so starting it again keeps any other round in progress.
    onAgain: () => { if (s.mode !== "guide") saveRun(null); void start({ ...s, resume: false, seed: s.mode === "daily" || s.mode === "guide" ? s.seed : (Math.random() * 2 ** 31) | 0 }); },
    onNext: () => { if (loadRun()) { showBoard(); return; } void start({ country: "ch", mode: "campaign", difficulty: getProfile().settings.difficulty, seed: (Math.random() * 2 ** 31) | 0 }); },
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
else {
  showBoard();
  // The campaign-stars list is new in 2.0: players who already have stars appear on it straight away.
  if (totalStars() > 0) sendStars();
  // Opened from a network's page on Toki: show that network.
  onCreation((id) => {
    void fetchNetwork(id).then((s) => {
      // Back to the board first, which asks before a round in progress is replaced.
      if (play) { play.save(); showBoard(); }
      if (typeof s === "string") board?.notice(s);
      else board?.offer(s);
    });
  });
}
// For trying things out while developing: a computer player.
if (import.meta.env.DEV) void import("./sim/bot").then((m) => { (window as unknown as { __Bot?: unknown }).__Bot = m.Bot; });
window.addEventListener("pagehide", () => play?.save());
