import { useEffect, useMemo, useState } from "react";
import { keysStatus, steamAchievementTotals, type AchievementTotals } from "../lib/backend";
import type { Game } from "../lib/types";
import { MINECRAFT } from "../lib/types";
import { PageHeader } from "../components/Slab";
import { Cover } from "../components/library/art";

const STORE: Record<string, string> = {
  steam: "Steam",
  gog: "GOG",
  curseforge: "Minecraft",
  prism: "Minecraft",
  modrinth: "Minecraft",
  itch: "itch.io",
  heroic: "Heroic",
  lutris: "Lutris",
  standalone: "Added by you",
};
const hrs = (m: number) => (m < 60 ? `${m} min` : `${Math.round(m / 60).toLocaleString()} h`);
const DAY = 86400;

/** One headline number. */
function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="terminal solid flex flex-col gap-1 p-4">
      <div className="text-[11px] uppercase tracking-wider text-steel-3">{label}</div>
      <div className="pixel text-[26px] leading-none text-brass-4">{value}</div>
      {hint && <div className="text-[11px] text-steel-3">{hint}</div>}
    </div>
  );
}

/** Horizontal bars for one measure (hours). One colour; the label names each bar. */
function Bars({ rows }: { rows: { key: string; label: string; minutes: number; game?: Game }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.minutes));
  return (
    <ol className="flex flex-col gap-[6px]">
      {rows.map((r) => (
        <li key={r.key} className="group flex items-center gap-3" title={`${r.label}: ${hrs(r.minutes)}`}>
          {r.game && (
            <div className="w-7 shrink-0 overflow-hidden rounded-[3px]">
              <Cover game={r.game} mini />
            </div>
          )}
          <div className="w-44 shrink-0 truncate text-[12px] text-bone">{r.label}</div>
          <div className="relative h-3 flex-1">
            <div
              className="absolute inset-y-0 left-0 rounded-r-[4px] bg-[var(--color-brass-3)] transition-[filter] group-hover:brightness-125"
              style={{ width: `${Math.max(1, (r.minutes / max) * 100)}%` }}
            />
          </div>
          <div className="w-16 shrink-0 text-right text-[12px] text-steel-3">{hrs(r.minutes)}</div>
        </li>
      ))}
    </ol>
  );
}

/**
 * STATS: playtime across every store in one place (Steam, GOG, Minecraft packs, itch.io,
 * your own games), from what each launcher records.
 */
export function Stats({ games }: { games: Game[] }) {
  const s = useMemo(() => {
    const now = Date.now() / 1000;
    const played = games.filter((g) => (g.playtimeMinutes ?? 0) > 0);
    const total = played.reduce((a, g) => a + (g.playtimeMinutes ?? 0), 0);
    const byStore = new Map<string, number>();
    for (const g of played) {
      const k = STORE[g.source] ?? (MINECRAFT.includes(g.source) ? "Minecraft" : g.source);
      byStore.set(k, (byStore.get(k) ?? 0) + (g.playtimeMinutes ?? 0));
    }
    const recent = games.filter((g) => g.lastPlayed && now - g.lastPlayed < 14 * DAY);
    const top = [...played].sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0));
    const never = games.filter((g) => !g.playtimeMinutes && g.source !== "r2modman").length;
    return { played, total, byStore, recent, top, never };
  }, [games]);

  const top = s.top[0];
  // Steam achievements for the games you've played (counted in the background).
  const steamIds = useMemo(
    () =>
      s.played
        .filter((g) => g.source === "steam")
        .map((g) => g.nativeId)
        .sort()
        .join(","),
    [s.played],
  );
  const [ach, setAch] = useState<AchievementTotals | "none" | null>(null);
  const [tableQuery, setTableQuery] = useState("");
  const tq = tableQuery.trim().toLowerCase();
  const tableRows = tq ? s.top.filter((g) => `${g.title} ${STORE[g.source] ?? g.source}`.toLowerCase().includes(tq)) : s.top;
  useEffect(() => {
    let live = true;
    keysStatus()
      .then((k): Promise<AchievementTotals | "none"> | "none" => (k.steam === "none" || !steamIds ? "none" : steamAchievementTotals(steamIds.split(","))))
      .then((a) => live && setAch(a))
      .catch(() => live && setAch("none"));
    return () => {
      live = false;
    };
  }, [steamIds]);
  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-1">
      <PageHeader>Stats</PageHeader>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <Tile label="Total playtime" value={hrs(s.total)} hint={`${(s.total / 60 / 24).toFixed(0)} days of play`} />
        <Tile label="Games played" value={s.played.length.toLocaleString()} hint={`of ${games.length.toLocaleString()} in your library`} />
        <Tile label="Played in the last 2 weeks" value={s.recent.length.toString()} />
        <Tile label="Most played" value={top ? hrs(top.playtimeMinutes ?? 0) : "None yet"} hint={top?.title} />
        <Tile label="Never played" value={s.never.toLocaleString()} hint="Your backlog" />
        {ach !== "none" && (
          <Tile
            label="Achievements"
            value={ach ? ach.unlocked.toLocaleString() : "…"}
            hint={
              ach
                ? `of ${ach.total.toLocaleString()} (${ach.total ? Math.round((ach.unlocked / ach.total) * 100) : 0}%) · ${ach.perfect} perfect game${ach.perfect === 1 ? "" : "s"}`
                : "Counting your Steam achievements…"
            }
          />
        )}
      </div>

      <div className="grid gap-3 xl:grid-cols-[1fr_1.4fr]">
        <section className="terminal solid flex flex-col gap-3 p-4" aria-label="Playtime by store">
          <div className="side-label">By store</div>
          <Bars rows={[...s.byStore.entries()].sort((a, b) => b[1] - a[1]).map(([k, m]) => ({ key: k, label: k, minutes: m }))} />
          <div className="side-label mt-2">Played lately</div>
          <ul className="flex flex-col gap-1 text-[12px]">
            {[...s.recent]
              .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
              .slice(0, 8)
              .map((g) => (
                <li key={g.id} className="flex justify-between gap-3">
                  <span className="truncate text-bone">{g.title}</span>
                  <span className="shrink-0 text-steel-3">{new Date((g.lastPlayed ?? 0) * 1000).toLocaleDateString()}</span>
                </li>
              ))}
            {s.recent.length === 0 && <li className="text-steel-3">Nothing in the last two weeks.</li>}
          </ul>
        </section>
        <section className="terminal solid flex flex-col gap-3 p-4" aria-label="Most played games">
          <div className="side-label">Most played</div>
          <Bars rows={s.top.slice(0, 15).map((g) => ({ key: g.id, label: g.title, minutes: g.playtimeMinutes ?? 0, game: g }))} />
        </section>
      </div>

      <details className="terminal solid p-4 text-[12px]">
        <summary className="cursor-pointer text-steel-3">All played games as a table</summary>
        <input
          className="field mt-3 w-72"
          placeholder="Search games or stores…"
          value={tableQuery}
          onChange={(e) => setTableQuery(e.target.value)}
          aria-label="Search played games"
        />
        {tq && (
          <span className="ml-3 text-steel-3">
            {tableRows.length} of {s.top.length} games · {hrs(tableRows.reduce((a, g) => a + (g.playtimeMinutes ?? 0), 0))}
          </span>
        )}
        <table className="mt-3 w-full text-left">
          <thead className="text-steel-3">
            <tr>
              <th className="font-normal">Game</th>
              <th className="font-normal">Store</th>
              <th className="text-right font-normal">Playtime</th>
              <th className="text-right font-normal">Last played</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-2 text-steel-3">
                  No games match.
                </td>
              </tr>
            )}
            {tableRows.map((g) => (
              <tr key={g.id} className="border-t border-[var(--ae-rim)]">
                <td className="py-1 text-bone">{g.title}</td>
                <td className="text-steel-3">{STORE[g.source] ?? g.source}</td>
                <td className="text-right">{hrs(g.playtimeMinutes ?? 0)}</td>
                <td className="text-right text-steel-3">{g.lastPlayed ? new Date(g.lastPlayed * 1000).toLocaleDateString() : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="text-[11px] text-steel-3">
        Playtime comes from each launcher's own records (Steam, GOG Galaxy, CurseForge, Prism, Modrinth). Steam counts every game you own, installed or not, with time from all your
        PCs. Launchers that don't record it, like itch.io, count as zero.
      </p>
    </div>
  );
}
