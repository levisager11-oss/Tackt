// The shapes of everything in a round. The whole round (`State`) is plain data:
// it can be copied (undo), saved (continue later) and replayed (tests).

export type Kind = "capital" | "city" | "town" | "village" | "resort" | "peak" | "cargo";
export type TrainType = "regio" | "express" | "freight" | "hsr" | "railcar";
export type Difficulty = "easy" | "normal" | "hard";
export type Mode = "campaign" | "endless" | "daily" | "free" | "guide";
export type Season = "spring" | "summer" | "autumn" | "winter";
export type Region = "europe" | "asia" | "americas" | "south";

export const PASSENGER_KINDS: Kind[] = ["capital", "city", "town", "village", "resort", "peak"];
export const TRAIN_TYPES: TrainType[] = ["regio", "express", "hsr", "freight", "railcar"];

export interface MapStation { name: string; kind: Kind; hub: boolean; x: number; y: number; pop: number }
export interface MapData {
  id: string; w: number; h: number; km: number; start: string[];
  country: number[][][]; land: number[][][]; lakes: number[][][]; mountains: number[][][];
  peaks: number[];
  /** Volcanoes (Java): outlines and where their craters are. */
  volcanoes?: number[][][]; vents?: number[];
  grid: { cell: number; cols: number; rows: number; data: string };
  stations: MapStation[];
}

export interface Passenger {
  dest: Kind;
  /** Seconds waited on platforms so far. */
  wait: number;
  patience: number;
  late: boolean;
  /** Where the journey began (for fares by distance). */
  from: number;
}

export interface Station {
  id: number; name: string; kind: Kind; x: number; y: number;
  /** A hub from the start (a big real city). */
  hub: boolean;
  /** Made a hub by the player. */
  built: boolean;
  open: boolean;
  openedAt: number;
  waiting: Passenger[];
  /** Crates waiting (cargo sites only). */
  crates: number;
  spawnAcc: number;
}

export interface Segment {
  id: number; a: number; b: number;
  /** Which of the two ways around the corner. */
  opt: 0 | 1;
  double: boolean;
  tunnel: boolean;
  /** Crosses water by ferry (slow) rather than by bridge. */
  ferry?: boolean;
  /** What was paid for it (for refunds). */
  paidBridge: number; paidDouble: number; paidTunnel: number;
}

export interface Line { id: number; color: number; stops: number[] }

export interface Train {
  id: number; type: TrainType; line: number; wagons: number;
  /** Index of the stop it is at, or left last. */
  i: number; dir: 1 | -1;
  state: "dwell" | "wait" | "run";
  /** While running: the segment, where it came from and where it goes. */
  seg: number; from: number; to: number;
  pos: number; speed: number;
  dwell: number;
  waitSince: number;
  /** Seconds it has stood still on the open track. */
  stuck: number;
  pax: Passenger[];
  crates: number; crateFrom: number;
}

export interface Card { id: string; }

export interface Stats {
  delivered: number; onTime: number; late: number;
  crates: number; earned: number; spent: number;
  dayDelivered: number; dayOnTime: number; dayBestDelivered: number;
  trainsPlaced: number; tunnels: number; bridges: number;
  bestDayPunctual: number;
  onlyRegio: boolean; longestLine: number; peaks: number;
  /** Trains that crossed water by ferry. */
  ferries: number;
}

export interface State {
  v: number;
  country: string; mode: Mode; difficulty: Difficulty; seed: number;
  /** A daily rule (or ""). */
  twist: string;
  rng: number;
  t: number;
  day: number;
  money: number;
  satisfaction: number;
  /** Seconds the satisfaction has been at zero. */
  zeroFor: number;
  over: boolean;
  won: number;
  stations: Station[];
  segments: Segment[];
  lines: Line[];
  trains: Train[];
  /** Flyovers built, by crossing key. */
  flyovers: Record<string, number>;
  /** Which train is in which crossing. */
  locks: Record<string, number>;
  ownedLines: number;
  depot: Record<TrainType, number>;
  depotWagons: number;
  unlocked: Record<TrainType, boolean>;
  vouchers: { double: number; tunnel: number; flyover: number; hub: number };
  perks: { patience: number; doors: number; signals: number; fares: number };
  /** Cards on offer (end of a day), or null. */
  offer: string[] | null;
  nextStationAt: number;
  nextId: number;
  /** Trains sent back to the depot (so putting one back does not count as a new train). */
  returned: number;
  stats: Stats;
  /** Free build: how many travellers come (0.3 … 2). */
  crowd: number;
  /** Things that happened this step, for sound and announcements. Emptied by the caller. */
  events: SimEvent[];
}

export type SimEvent =
  | { e: "depart"; line: number; station: number; type: TrainType }
  | { e: "arrive"; line: number; station: number; n: number; type: TrainType }
  | { e: "station"; station: number }
  | { e: "late"; station: number }
  | { e: "day"; day: number }
  | { e: "season"; season: Season }
  | { e: "unlock"; type: TrainType }
  | { e: "cargo"; station: number; pay: number }
  | { e: "star"; n: number }
  | { e: "warn"; level: 1 | 2 }
  | { e: "over" }
  | { e: "blocked"; train: number };

export interface Result { ok: boolean; why?: string; cost?: number }
