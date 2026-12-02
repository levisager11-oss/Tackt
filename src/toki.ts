// The few calls into Toki (the game site Tackt is played on). Outside Toki they do nothing.

interface Toki {
  score?: (points: number, board?: string) => void;
  achievement?: (id: string) => void;
  event?: (name: string) => void;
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
