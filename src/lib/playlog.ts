import type { Game } from "./types";
import { getUserData, loadUserData, setUserData } from "./userdata";

/**
 * Play time per day, kept by the hub: each library scan compares every game's total
 * minutes with the last scan and books the difference on today's date. Launchers only
 * record totals, so the history starts the first time this runs.
 */
export type PlayLog = { totals: Record<string, number>; days: Record<string, Record<string, number>>; since: number };

const KEY = "playLog";
const KEEP_DAYS = 3 * 366;
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function recordPlaytime(games: Game[]) {
  if (!games.length) return;
  await loadUserData();
  const log = getUserData<PlayLog | null>(KEY, null) ?? { totals: {}, days: {}, since: Date.now() / 1000 };
  const today = dayKey(new Date());
  let changed = false;
  for (const g of games) {
    const now = g.playtimeMinutes ?? 0;
    const was = log.totals[g.id];
    if (was === undefined || now < was) {
      // New to the hub (or a launcher reset): start counting from here.
      log.totals[g.id] = now;
      changed = true;
      continue;
    }
    if (now > was) {
      const day = (log.days[today] ??= {});
      day[g.id] = (day[g.id] ?? 0) + (now - was);
      log.totals[g.id] = now;
      changed = true;
    }
  }
  if (!changed) return;
  const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 86400_000));
  for (const d of Object.keys(log.days)) if (d < cutoff) delete log.days[d];
  setUserData(KEY, log);
}

export const readPlayLog = async () => {
  await loadUserData();
  return getUserData<PlayLog | null>(KEY, null);
};

/** Minutes per day (all games) between two dates, as [dayKey, minutes]. */
export const minutesByDay = (log: PlayLog) => Object.entries(log.days).map(([d, games]) => [d, Object.values(games).reduce((a, b) => a + b, 0)] as const);
