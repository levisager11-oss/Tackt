// What the game remembers between rounds: stars, best scores, settings, achievements and the round in progress.
// Everything is in localStorage, which Toki carries to the player's other devices.

import { COUNTRIES, DIFF } from "./sim/rules";
import type { Difficulty, Region, State } from "./sim/types";
import { sendAchievement, sendScore } from "./toki";

export interface Profile {
  v: 1;
  stars: Record<string, number>;
  hard: Record<string, number>;
  best: Record<string, number>;
  daily: Record<string, number>;
  dailyDays: string[];
  totals: { travellers: number; trains: number; rounds: number };
  ach: Record<string, 1>;
  seen: Record<string, 1>;
  settings: { dark: boolean; sound: boolean; music: boolean; difficulty: Difficulty };
}

const KEY = "tackt.profile", RUN = "tackt.run";

function blank(): Profile {
  const dark = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  return {
    v: 1, stars: {}, hard: {}, best: {}, daily: {}, dailyDays: [], totals: { travellers: 0, trains: 0, rounds: 0 }, ach: {}, seen: {},
    settings: { dark, sound: true, music: true, difficulty: "normal" },
  };
}

let profile: Profile | null = null;

export function getProfile(): Profile {
  if (profile) return profile;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const b = blank();
      profile = { ...b, ...p, totals: { ...b.totals, ...p.totals }, settings: { ...b.settings, ...p.settings } };
      return profile!;
    }
  } catch { /* a broken or blocked store: start fresh */ }
  profile = blank();
  return profile;
}

export function saveProfile() {
  try { localStorage.setItem(KEY, JSON.stringify(getProfile())); } catch { /* storage full or blocked */ }
}

export function totalStars(p = getProfile()): number {
  return COUNTRIES.reduce((a, c) => a + (p.stars[c.id] ?? 0), 0);
}
export const MAX_STARS = COUNTRIES.length * 3;
/** The campaign-stars list on Toki. */
export function sendStars(p = getProfile()) { sendScore(totalStars(p), "stars"); }
export function isOpen(id: string, p = getProfile()): boolean {
  const c = COUNTRIES.find((x) => x.id === id)!;
  return totalStars(p) >= c.needs;
}
export function totalScore(p = getProfile(), region?: Region): number {
  return COUNTRIES.reduce((a, c) => a + (!region || c.region === region ? p.best[c.id] ?? 0 : 0), 0);
}

export function unlock(id: string): boolean {
  const p = getProfile();
  sendAchievement(id);
  if (p.ach[id]) return false;
  p.ach[id] = 1;
  return true;
}

/** Records an endless score and sends the lists it counts for. */
export function recordEndless(country: string, difficulty: Difficulty, score: number) {
  const p = getProfile();
  if (!DIFF[difficulty].ranked) return;
  const c = COUNTRIES.find((x) => x.id === country)!;
  if (score > (p.best[country] ?? 0)) p.best[country] = score;
  sendScore(totalScore(p));
  sendScore(totalScore(p, c.region), c.region);
}

export function today(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function recordDaily(score: number) {
  const p = getProfile(), day = today();
  if (score > (p.daily[day] ?? 0)) p.daily[day] = score;
  if (!p.dailyDays.includes(day)) p.dailyDays.push(day);
  p.dailyDays = p.dailyDays.slice(-60);
  for (const k of Object.keys(p.daily)) if (!p.dailyDays.slice(-14).includes(k)) delete p.daily[k];
  sendScore(score, "daily");
}

// The round in progress.
/** A published network a round was opened from. */
export interface NetInfo { id: string; name: string; by: string; mine: boolean }
export interface SavedRun { state: State; cam?: { x: number; y: number; z: number; auto: boolean }; speed: number; day?: string; net?: NetInfo }

export function saveRun(run: SavedRun | null) {
  try {
    if (!run) localStorage.removeItem(RUN);
    else localStorage.setItem(RUN, JSON.stringify(run));
  } catch { /* too big or blocked: the round just isn't kept */ }
}
export function loadRun(): SavedRun | null {
  try {
    const raw = localStorage.getItem(RUN);
    if (!raw) return null;
    const run = JSON.parse(raw) as SavedRun;
    return run && run.state && typeof run.state.t === "number" ? run : null;
  } catch { return null; }
}
