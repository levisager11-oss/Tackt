// The calls into Toki (the game site Tackt is played on). Outside Toki they do nothing.

export interface Creation { id: string; name: string; by: string; picture: string; remixOf: string | null; at: string; mine: boolean; data?: string }
export type ShareState = "ready" | "login" | "off";

interface Toki {
  score?: (points: number, board?: string) => void;
  achievement?: (id: string) => void;
  event?: (name: string) => void;
  share?: (c: { name: string; data: string; picture: string; remixOf: string | null }) => Promise<{ id: string }>;
  creations?: (o: { list: "new" | "friends" | "mine"; after?: string | null; limit?: number }) => Promise<{ items: Creation[]; next: string | null }>;
  creation?: (id: string) => Promise<Creation>;
  unshare?: (id: string) => Promise<boolean>;
  report?: (id: string) => Promise<boolean>;
  onCreation?: (fn: (id: string) => void) => void;
  onShare?: (fn: (state: ShareState) => void) => void;
  shareState?: ShareState | null;
}
const toki = (): Toki | undefined => (window as unknown as { toki?: Toki }).toki;

export function sendScore(points: number, board?: string) {
  try { if (points > 0) board ? toki()?.score?.(points, board) : toki()?.score?.(points); } catch { /* Toki's own trouble */ }
}
export function sendAchievement(id: string) {
  try { toki()?.achievement?.(id); } catch { /* ignore */ }
}
export function sendEvent(name: string) {
  try { toki()?.event?.(name); } catch { /* ignore */ }
}

// ───────── Creations: networks players publish on Toki ─────────

/** "ready", "login" or "off" (also outside Toki, and until Toki has said). */
export function shareState(): ShareState { return toki()?.shareState ?? "off"; }

const shareFns: ((s: ShareState) => void)[] = [];
let listening = false;
/** Calls fn when publishing becomes possible or impossible. */
export function onShare(fn: (s: ShareState) => void) {
  shareFns.push(fn);
  if (listening) return;
  listening = true;
  try { toki()?.onShare?.((s) => { for (const f of shareFns) f(s); }); } catch { /* ignore */ }
}
/** Calls fn with the id of a network the game was opened to show (from Toki's page). */
export function onCreation(fn: (id: string) => void) {
  try { toki()?.onCreation?.(fn); } catch { /* ignore */ }
}

/** A short text for anything Toki says no to. */
export function shareError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "error";
  switch (code) {
    case "not_in_toki": return "Networks can be shared when you play on Toki.";
    case "login": return "Log in on Toki to do that.";
    case "off": return "Sharing networks is switched off right now.";
    case "too_big": return "This network is too big to publish.";
    case "limit": return "You have published a lot already. Take one down, or try again tomorrow.";
    case "name": return "That name can't be used. Try another one.";
    case "gone": return "That network has been taken down.";
    case "busy": return "Toki is busy. Try again in a moment.";
    default: return "Something went wrong. Try again.";
  }
}

const none = (): Promise<never> => Promise.reject(Object.assign(new Error("not_in_toki"), { code: "not_in_toki" }));
export const creations = {
  publish: (name: string, data: string, picture: string, remixOf: string | null) => toki()?.share?.({ name, data, picture, remixOf }) ?? none(),
  list: (list: "new" | "friends" | "mine", after: string | null = null) => toki()?.creations?.({ list, after, limit: 12 }) ?? none(),
  get: (id: string) => toki()?.creation?.(id) ?? none(),
  takeDown: (id: string) => toki()?.unshare?.(id) ?? none(),
  report: (id: string) => toki()?.report?.(id) ?? none(),
};
