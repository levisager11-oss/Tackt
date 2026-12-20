// All the numbers of the game in one place: trains, prices, difficulty, the countries and the guided first line.

import type { Difficulty, Kind, Region, TrainType } from "./types";

export const DAY = 120; // seconds of play per day at normal speed
export const DAYS_PER_SEASON = 3;
export const STEP = 1 / 30;

export interface TrainSpec {
  name: string; short: string;
  price: number; speed: number; cap: number; len: number; maxWagons: number; dwell: number;
  about: string;
}

export const TRAINS: Record<TrainType, TrainSpec> = {
  regio: { name: "Regio", short: "R", price: 120, speed: 30, cap: 6, len: 15, maxWagons: 3, dwell: 1.3, about: "Stops everywhere." },
  express: { name: "Express", short: "X", price: 220, speed: 46, cap: 8, len: 17, maxWagons: 4, dwell: 1.5, about: "Stops at hubs and line ends only." },
  hsr: { name: "High-speed", short: "H", price: 460, speed: 76, cap: 10, len: 20, maxWagons: 4, dwell: 1.6, about: "Hubs only. Full speed needs double track." },
  freight: { name: "Freight", short: "F", price: 200, speed: 21, cap: 8, len: 18, maxWagons: 6, dwell: 2.6, about: "Carries crates from yards to cities for money." },
  railcar: { name: "Mountain railcar", short: "M", price: 90, speed: 22, cap: 4, len: 10, maxWagons: 1, dwell: 1.1, about: "The only train that climbs steep track." },
};

export const WAGON_PRICE = 60;
export const WAGON_LEN = 9;
export const LINE_PRICES = [0, 0, 0, 180, 320, 480, 680, 900];
export const MAX_LINES = 8;
export const COST = { double: 1.15, tunnel: 2.3, bridge: 2.2, flyover: 150, hub: 240, refund: 0.5 };
export const HSR_SLOW = 34; // high-speed trains on single track
export const STEEP_SPEED = 0.8;
/** Where water is crossed by ferry (Norway): a share of a bridge's price, and the speed on board. */
export const FERRY = { cost: 0.3, speed: 8 };

export const LINE_COLORS = ["#e4002b", "#0072ce", "#00a651", "#f59e0b", "#8e44ad", "#00a9b5", "#ec4899", "#7a5230"];
export const LINE_NAMES = ["Red", "Blue", "Green", "Amber", "Purple", "Teal", "Pink", "Brown"];

export const KIND_NAME: Record<Kind, string> = {
  capital: "Capital", city: "City", town: "Town", village: "Village", resort: "Resort", peak: "Peak", cargo: "Freight yard",
};

/** How strongly each kind of place draws travellers, and how many it sends. */
export const DRAW: Record<Kind, number> = { capital: 2.2, city: 3, town: 2.2, village: 1.2, resort: 1, peak: 0.8, cargo: 0 };
export const SENDS: Record<Kind, number> = { capital: 1.5, city: 1.5, town: 1.1, village: 0.8, resort: 0.6, peak: 0.45, cargo: 0 };

export interface Diff { name: string; patience: number; spawn: number; money: number; loss: number; score: number; ranked: boolean }
export const DIFF: Record<Difficulty, Diff> = {
  easy: { name: "Easy", patience: 1.3, spawn: 0.85, money: 1.4, loss: 0.7, score: 1, ranked: false },
  normal: { name: "Normal", patience: 1, spawn: 1, money: 1, loss: 1, score: 1, ranked: true },
  hard: { name: "Hard", patience: 0.82, spawn: 1.15, money: 0.8, loss: 1.25, score: 1.5, ranked: true },
};

export const BASE = {
  patience: 58,
  spawn: 0.042, // travellers per second for a place that sends 1, on day one
  growth: 0.07, // more travellers each day …
  growth2: 0.004, // … and faster the longer a round lasts
  growth3: 0.0003,
  fare: 4,
  crate: 13,
  satStart: 78,
  satGain: 0.3,
  satLate: 1.5,
  satDrain: 0.035,
  zeroGrace: 24,
  startMoney: 320,
  firstStation: 26,
};

export interface Mods {
  patience: number; spawn: number; fare: number; freightPay: number;
  doubleCost: number; tunnelCost: number; bridgeCost: number; hsrPrice: number;
  rush: number; capacity: number; capitalPull: number; resortSummer: number;
  transferFresh: boolean; distanceFare: boolean; freightPriority: boolean;
  /** Water is crossed by ferry instead of a bridge. */
  ferries: boolean;
  /** Train speed in winter outside tunnels (snow). */
  winterSlow: number;
  /** Autumn harvest: freight yards fill twice as fast and crates pay double. */
  harvest: boolean;
}
const MODS: Mods = {
  patience: 1, spawn: 1, fare: 1, freightPay: 1, doubleCost: 1, tunnelCost: 1, bridgeCost: 1, hsrPrice: 1,
  rush: 1, capacity: 1, capitalPull: 0, resortSummer: 1, transferFresh: false, distanceFare: false, freightPriority: false,
  ferries: false, winterSlow: 1, harvest: false,
};

export interface Country {
  id: string; name: string; region: Region;
  /** The country's own rule, as shown on the board. */
  rule: string; ruleText: string;
  mods: Mods;
  /** Day (0 = from the start) each train type arrives. */
  unlock: Record<TrainType, number>;
  /** Day the first freight yard may appear. */
  cargoFrom: number;
  maxStations: number; stationEvery: number;
  /** Travellers to carry for one, two and three stars. */
  target: [number, number, number];
  south: boolean;
  /** Stars needed to open it. */
  needs: number;
  accent: string;
  /** Shape of the trains' noses: 0 round, 1 pointed, 2 square. */
  nose: 0 | 1 | 2;
  /** The country's own look: the colour of its land and its sea, which colour its first line has, and the trains' window band. */
  paper: string; sea: string; first: number; band: "light" | "dark";
  /** The notes its network plays (semitones above the root). */
  scale: number[]; root: number;
  /** Guided first line only: the order the stations open in. */
  order?: string[];
}

function c(o: Omit<Country, "mods"> & { mods?: Partial<Mods> }): Country {
  return { ...o, mods: { ...MODS, ...(o.mods ?? {}) } };
}

const MAJOR_PENTA = [0, 2, 4, 7, 9];
const MINOR_PENTA = [0, 3, 5, 7, 10];

export const COUNTRIES: Country[] = [
  c({
    id: "ch", name: "Switzerland", region: "europe", rule: "Clockwork connections",
    ruleText: "Travellers who change trains start waiting afresh.",
    mods: { transferFresh: true },
    unlock: { regio: 0, railcar: 1, express: 2, freight: 3, hsr: 6 }, cargoFrom: 3,
    maxStations: 20, stationEvery: 46, target: [150, 450, 900], south: false, needs: 0, accent: "#e4002b", nose: 0,
    paper: "#fffdfb", sea: "#e3ecf3", first: 0, band: "light",
    scale: MAJOR_PENTA, root: 57,
  }),
  c({
    id: "nl", name: "Netherlands", region: "europe", rule: "Flat and busy",
    ruleText: "Double track costs half. Rush hours are fiercer.",
    mods: { doubleCost: 0.5, rush: 1.4 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 3, hsr: 6 }, cargoFrom: 3,
    maxStations: 22, stationEvery: 44, target: [300, 650, 1100], south: false, needs: 1, accent: "#f59e0b", nose: 0,
    paper: "#fffdf3", sea: "#d9e8f3", first: 3, band: "light",
    scale: [0, 2, 4, 5, 7, 9], root: 55,
  }),
  c({
    id: "it", name: "Italy", region: "europe", rule: "La bella stagione",
    ruleText: "In summer, crowds head for the resorts and pay double.",
    mods: { resortSummer: 2.2 },
    unlock: { regio: 0, express: 1, railcar: 0, freight: 3, hsr: 5 }, cargoFrom: 3,
    maxStations: 24, stationEvery: 44, target: [320, 700, 1200], south: false, needs: 2, accent: "#00a651", nose: 1,
    paper: "#fffbf1", sea: "#dbebf0", first: 2, band: "light",
    scale: [0, 2, 3, 5, 7, 8], root: 57,
  }),
  c({
    id: "gb", name: "Great Britain", region: "europe", rule: "All change for London",
    ruleText: "A third of all travellers want the capital. Freight runs from day one.",
    mods: { capitalPull: 0.33 },
    unlock: { regio: 0, express: 1, railcar: 0, freight: 0, hsr: 5 }, cargoFrom: 1,
    maxStations: 24, stationEvery: 43, target: [340, 750, 1300], south: false, needs: 4, accent: "#0072ce", nose: 2,
    paper: "#fafcfb", sea: "#dee7ee", first: 1, band: "dark",
    scale: [0, 2, 4, 7, 9, 11], root: 53,
  }),
  c({
    id: "fr", name: "France", region: "europe", rule: "Grande vitesse",
    ruleText: "High-speed trains from day one, at a friendlier price.",
    mods: { hsrPrice: 0.7 },
    unlock: { regio: 0, express: 1, railcar: 0, freight: 2, hsr: 0 }, cargoFrom: 2,
    maxStations: 26, stationEvery: 42, target: [360, 800, 1400], south: false, needs: 6, accent: "#8e44ad", nose: 1,
    paper: "#fcfbff", sea: "#e1e8f6", first: 4, band: "light",
    scale: [0, 2, 4, 6, 7, 9], root: 55,
  }),
  c({
    id: "de", name: "Germany", region: "europe", rule: "Freight corridor",
    ruleText: "Freight yards open early and crates pay half as much again.",
    mods: { freightPay: 1.5 },
    unlock: { regio: 0, express: 1, railcar: 0, freight: 0, hsr: 4 }, cargoFrom: 0,
    maxStations: 28, stationEvery: 41, target: [380, 850, 1500], south: false, needs: 8, accent: "#111827", nose: 2,
    paper: "#fbfbf8", sea: "#e1e7ec", first: 5, band: "dark",
    scale: [0, 2, 3, 5, 7, 10], root: 52,
  }),
  c({
    id: "jp", name: "Japan", region: "asia", rule: "To the second",
    ruleText: "Travellers are far less patient, but fares are 60% higher. High-speed from day one.",
    mods: { patience: 0.75, fare: 1.6 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 2, hsr: 0 }, cargoFrom: 2,
    maxStations: 26, stationEvery: 40, target: [400, 900, 1600], south: false, needs: 10, accent: "#e4002b", nose: 1,
    paper: "#fffafa", sea: "#e3e9f4", first: 6, band: "light",
    scale: [0, 2, 3, 7, 8], root: 57,
  }),
  c({
    id: "za", name: "South Africa", region: "south", rule: "Mineral lines",
    ruleText: "Fares are low, but crates pay double.",
    mods: { fare: 0.7, freightPay: 2 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 0, hsr: 5 }, cargoFrom: 0,
    maxStations: 26, stationEvery: 40, target: [360, 820, 1500], south: true, needs: 12, accent: "#00a651", nose: 2,
    paper: "#fff9ec", sea: "#dbebec", first: 2, band: "dark",
    scale: MAJOR_PENTA, root: 50,
  }),
  c({
    id: "no", name: "Norway", region: "europe", rule: "Fjords and ferries",
    ruleText: "Fjords are crossed by ferry: cheap, but slow. A bridge costs more. Tunnels are cheaper, and snow slows trains in winter.",
    mods: { ferries: true, tunnelCost: 0.55, winterSlow: 0.8 },
    unlock: { regio: 0, railcar: 0, express: 1, freight: 2, hsr: 5 }, cargoFrom: 2,
    maxStations: 28, stationEvery: 41, target: [340, 760, 1350], south: false, needs: 13, accent: "#ba0c2f", nose: 1,
    paper: "#fbfcfe", sea: "#d8e6f1", first: 1, band: "dark",
    scale: [0, 2, 3, 5, 7, 9], root: 50,
  }),
  c({
    id: "au", name: "Australia", region: "south", rule: "Tyranny of distance",
    ruleText: "Everything is far apart. Travellers pack 50% more patience.",
    mods: { patience: 1.5, spawn: 1.1 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 1, hsr: 3 }, cargoFrom: 1,
    maxStations: 28, stationEvery: 39, target: [420, 950, 1700], south: true, needs: 14, accent: "#f59e0b", nose: 0,
    paper: "#fff5e6", sea: "#d8ecf1", first: 3, band: "light",
    scale: [0, 2, 5, 7, 9], root: 48,
  }),
  c({
    id: "in", name: "India", region: "asia", rule: "Crowds",
    ruleText: "Half as many travellers again, and every train carries half as many again.",
    mods: { spawn: 1.5, capacity: 1.5 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 1, hsr: 4 }, cargoFrom: 1,
    maxStations: 30, stationEvery: 38, target: [520, 1150, 2000], south: false, needs: 16, accent: "#ec4899", nose: 0,
    paper: "#fff7ee", sea: "#dbecee", first: 4, band: "light",
    scale: [0, 1, 4, 5, 7, 8], root: 50,
  }),
  c({
    id: "jv", name: "Java", region: "asia", rule: "Ring of fire",
    ruleText: "Volcanoes can't be tunnelled: go round them, or climb by railcar. Crowded cities send 30% more travellers.",
    mods: { spawn: 1.3 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 1, hsr: 4 }, cargoFrom: 1,
    maxStations: 30, stationEvery: 37, target: [520, 1150, 2050], south: true, needs: 17, accent: "#e4002b", nose: 0,
    paper: "#fbfdf3", sea: "#d4eaec", first: 0, band: "light",
    scale: [0, 1, 3, 7, 8], root: 52,
  }),
  c({
    id: "br", name: "Brazil", region: "americas", rule: "Long hauls",
    ruleText: "Fares grow with distance: far-apart cities pay best.",
    mods: { distanceFare: true },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 1, hsr: 3 }, cargoFrom: 1,
    maxStations: 30, stationEvery: 38, target: [440, 1000, 1800], south: true, needs: 18, accent: "#00a9b5", nose: 0,
    paper: "#f6fcf2", sea: "#d7edf0", first: 5, band: "light",
    scale: [0, 2, 4, 7, 9, 10], root: 52,
  }),
  c({
    id: "us", name: "United States", region: "americas", rule: "Freight has right of way",
    ruleText: "Freight trains never wait for passenger trains, and crates pay 75% more.",
    mods: { freightPriority: true, freightPay: 1.75, patience: 0.9 },
    unlock: { regio: 0, express: 0, railcar: 0, freight: 0, hsr: 3 }, cargoFrom: 0,
    maxStations: 34, stationEvery: 36, target: [460, 1050, 1900], south: false, needs: 20, accent: "#0072ce", nose: 2,
    paper: "#fbfbfe", sea: "#dfe7f2", first: 1, band: "dark",
    scale: MINOR_PENTA, root: 48,
  }),
  c({
    id: "ar", name: "Argentina", region: "americas", rule: "Harvest trains",
    ruleText: "Every autumn the grain harvest fills the freight yards and crates pay double. Many travellers head for Buenos Aires.",
    mods: { harvest: true, capitalPull: 0.2, patience: 1.15 },
    unlock: { regio: 0, express: 0, railcar: 1, freight: 0, hsr: 3 }, cargoFrom: 0,
    maxStations: 32, stationEvery: 37, target: [480, 1100, 2000], south: true, needs: 22, accent: "#74acdf", nose: 2,
    paper: "#fffaf0", sea: "#d9e9f3", first: 1, band: "light",
    scale: [0, 2, 3, 5, 7, 8, 11], root: 50,
  }),
];

/** The countries the game opened with (the "all twelve" achievements count these). */
export const FIRST_TWELVE = ["ch", "nl", "it", "gb", "fr", "de", "jp", "za", "au", "in", "br", "us"];
/** Countries added in 2.0. */
export const NEW_LANDS = ["no", "jv", "ar"];

/** The guided first line: a small country, a short goal, nothing to lose. */
export const GUIDE = c({
  id: "lu", name: "Luxembourg", region: "europe", rule: "Your first line",
  ruleText: "A small country to learn the ropes in. Nothing can go wrong here.",
  mods: { spawn: 3, patience: 1.8 },
  unlock: { regio: 0, express: 99, railcar: 99, freight: 99, hsr: 99 }, cargoFrom: 99,
  maxStations: 5, stationEvery: 30, target: [30, 30, 30], south: false, needs: 0, accent: "#00a1de", nose: 0,
  paper: "#fffdf8", sea: "#e2ebf2", first: 0, band: "light",
  scale: MAJOR_PENTA, root: 57,
  order: ["Esch", "Ettelbruck", "Remich"],
});
export const GUIDE_TARGET = 30;

export const countryById = (id: string): Country => (id === GUIDE.id ? GUIDE : COUNTRIES.find((x) => x.id === id) ?? COUNTRIES[0]);
export const REGION_NAME: Record<Region, string> = { europe: "Europe", asia: "Asia", americas: "The Americas", south: "Southern lines" };

/** The cards offered at the end of a day. */
export interface CardDef { id: string; name: string; text: string; from: number; weight: number; needs?: TrainType }
export const CARDS: CardDef[] = [
  { id: "regio", name: "Regio set", text: "A free Regio train for your depot.", from: 0, weight: 3 },
  { id: "wagons", name: "Two wagons", text: "Two free wagons for your depot.", from: 0, weight: 3 },
  { id: "express", name: "Express set", text: "A free Express train.", from: 1, weight: 2, needs: "express" },
  { id: "freight", name: "Freight loco", text: "A free Freight train.", from: 1, weight: 1.5, needs: "freight" },
  { id: "railcar", name: "Mountain railcar", text: "A free railcar for steep track.", from: 0, weight: 1.2, needs: "railcar" },
  { id: "hsr", name: "High-speed prototype", text: "A free High-speed train.", from: 4, weight: 0.9, needs: "hsr" },
  { id: "line", name: "Line concession", text: "One more line, free of charge.", from: 1, weight: 1.6 },
  { id: "double", name: "Second track", text: "Your next double track is free.", from: 0, weight: 2.2 },
  { id: "tunnel", name: "Tunnel boring machine", text: "Your next tunnel is free.", from: 1, weight: 1.3 },
  { id: "flyover", name: "Flyover grant", text: "Your next flyover is free.", from: 1, weight: 1.3 },
  { id: "hub", name: "Station expansion", text: "Your next hub upgrade is free.", from: 1, weight: 1.6 },
  { id: "subsidy", name: "Subsidy", text: "Cash for the network.", from: 0, weight: 2.2 },
  { id: "patience", name: "Waiting rooms", text: "Travellers wait 12% longer.", from: 2, weight: 1.4 },
  { id: "doors", name: "Wider doors", text: "Trains spend 20% less time at platforms.", from: 2, weight: 1.4 },
  { id: "signals", name: "Modern signalling", text: "Trains may follow each other more closely.", from: 2, weight: 1.2 },
  { id: "fares", name: "Fare reform", text: "Every ticket earns 10% more.", from: 2, weight: 1.3 },
];
export const cardById = (id: string) => CARDS.find((x) => x.id === id)!;

/** The daily challenge's extra rules. */
export interface Twist { id: string; name: string; text: string }
export const TWISTS: Twist[] = [
  { id: "regio-only", name: "Stopping service", text: "Only Regio trains and railcars today." },
  { id: "double-rush", name: "Double rush", text: "Rush hours are twice as heavy." },
  { id: "no-tunnels", name: "No digging", text: "Tunnels cannot be built." },
  { id: "single-track", name: "Single file", text: "No double track today." },
  { id: "tight-budget", name: "Tight budget", text: "You start with half the money and fares are 25% lower." },
  { id: "impatient", name: "In a hurry", text: "Travellers have 25% less patience." },
  { id: "freight-boom", name: "Freight boom", text: "Freight is open from the start and pays double." },
  { id: "short-trains", name: "Short platforms", text: "No train may pull more than one wagon." },
  { id: "two-lines", name: "Lean network", text: "No more lines can be bought. Make three count." },
  { id: "rich", name: "Grand opening", text: "Triple starting money, but twice as many travellers." },
];
export const twistById = (id: string) => TWISTS.find((x) => x.id === id);
export const DAILY_DAYS = 5;
