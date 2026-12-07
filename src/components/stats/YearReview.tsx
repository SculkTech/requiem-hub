import { useEffect, useMemo, useState } from "react";
import type { Game } from "../../lib/types";
import { screenshotsList } from "../../lib/backend";
import { loadUserData, getUserData, setUserData } from "../../lib/userdata";
import { Cover } from "../library/art";
import { usePlayLog, yearFacts } from "./PlayTimeCharts";

/** Play time per game when the hub first saw this year, so hours "this year" can be worked out. */
type Baseline = { year: number; at: number; minutes: Record<string, number> };
const hrs = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);

/**
 * YEAR IN REVIEW: games you played this year, your top games by hours this year (counted
 * from when the hub started keeping track), achievements and screenshots this year.
 */
export function YearReview({ games, achievementsThisYear }: { games: Game[]; achievementsThisYear: number | null }) {
  const year = new Date().getFullYear();
  const start = new Date(year, 0, 1).getTime() / 1000;
  const [base, setBase] = useState<Baseline | null>(null);
  const [shots, setShots] = useState<number | null>(null);
  const facts = yearFacts(usePlayLog(), year);

  // Keep a baseline per year: the first time the hub sees a new year, it notes everyone's totals.
  useEffect(() => {
    if (games.length === 0) return;
    loadUserData().then(() => {
      let b = getUserData<Baseline | null>("playBaseline", null);
      const now = Date.now() / 1000;
      if (!b || b.year !== year) {
        b = { year, at: now, minutes: Object.fromEntries(games.map((g) => [g.id, g.playtimeMinutes ?? 0])) };
        setUserData("playBaseline", b);
      } else {
        // Games new to the library since then start from what they have now.
        const missing = games.filter((g) => b!.minutes[g.id] === undefined);
        if (missing.length) {
          b = { ...b, minutes: { ...b.minutes, ...Object.fromEntries(missing.map((g) => [g.id, g.playtimeMinutes ?? 0])) } };
          setUserData("playBaseline", b);
        }
      }
      setBase(b);
    });
  }, [games, year]);

  useEffect(() => {
    let live = true;
    screenshotsList()
      .then((gs) => live && setShots(gs.reduce((n, g) => n + g.shots.filter((s) => s.taken >= start).length, 0)))
      .catch(() => live && setShots(null));
    return () => {
      live = false;
    };
  }, [start]);

  const playedThisYear = useMemo(() => games.filter((g) => (g.lastPlayed ?? 0) >= start), [games, start]);
  const top = useMemo(() => {
    if (!base) return [];
    return games
      .map((g) => ({ g, m: Math.max(0, (g.playtimeMinutes ?? 0) - (base.minutes[g.id] ?? g.playtimeMinutes ?? 0)) }))
      .filter((x) => x.m > 0)
      .sort((a, b) => b.m - a.m);
  }, [games, base]);
  const tracked = top.reduce((n, x) => n + x.m, 0);
  const sinceLabel = base && base.at > start + 86400 ? `since ${new Date(base.at * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "this year";

  return (
    <section className="terminal solid year-card flex flex-col gap-3 p-4" aria-label={`${year} in review`}>
      <div className="flex items-baseline gap-3">
        <div className="pixel text-[18px] text-brass-4">{year} in review</div>
        <div className="text-[11px] text-steel-3">Hours count {sinceLabel}, from when the hub started keeping track.</div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        <Fact label="Games played" value={playedThisYear.length.toLocaleString()} />
        <Fact label={`Hours ${sinceLabel}`} value={base ? hrs(tracked) : "…"} />
        <Fact label="Achievements" value={achievementsThisYear === null ? "–" : achievementsThisYear.toLocaleString()} />
        <Fact label="Screenshots" value={shots === null ? "–" : shots.toLocaleString()} />
        {facts && facts.days > 0 && (
          <>
            <Fact label="Days you played" value={facts.days.toLocaleString()} />
            <Fact label="Longest streak" value={`${facts.streak} day${facts.streak === 1 ? "" : "s"}`} />
            <Fact label="Busiest month" value={facts.busiest} />
          </>
        )}
      </div>
      {top.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {top.slice(0, 5).map(({ g, m }, i) => (
            <div key={g.id} className="flex w-[120px] shrink-0 flex-col gap-1">
              <div className="relative overflow-hidden rounded-[6px]">
                <Cover game={g} />
                <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 text-[12px] font-bold text-brass-4">#{i + 1}</span>
              </div>
              <div className="truncate text-[12px] text-bone">{g.title}</div>
              <div className="text-[11px] text-steel-3">{hrs(m)}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-steel-3">
          {playedThisYear.length
            ? `You've played ${playedThisYear.length} games this year. Your top games by hours show here once you've played more since the hub started counting.`
            : "Nothing played yet this year."}
        </p>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[6px] border border-[var(--ae-rim)] bg-[var(--ae-slot)] px-3 py-2">
      <div className="text-[11px] uppercase tracking-wider text-steel-3">{label}</div>
      <div className="pixel text-[20px] leading-tight text-bone">{value}</div>
    </div>
  );
}
