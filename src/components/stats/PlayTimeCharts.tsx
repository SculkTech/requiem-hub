import { useEffect, useMemo, useState } from "react";
import { inTauri } from "../../lib/backend";
import { dayKey, minutesByDay, readPlayLog, type PlayLog } from "../../lib/playlog";
import { ColumnChart, type Column } from "../Charts";
import { SmallButton } from "../Slab";

const hrs = (m: number) => (m === 0 ? "0" : m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const axisHrs = (m: number) => (m < 60 && m > 0 ? `${Math.round(m)}m` : `${Math.round(m / 60)}h`);

/** Browser preview only: a few months of made-up play so the charts have something to show. */
function sampleLog(): PlayLog {
  const days: PlayLog["days"] = {};
  for (let i = 0; i < 330; i++) {
    const d = new Date(Date.now() - i * 86400_000);
    const m = Math.max(0, Math.round(60 * (1.4 + Math.sin(i / 9) + (d.getDay() % 6 === 0 ? 1.5 : 0)) - 40));
    if (m > 0 && i % 5 !== 3) days[dayKey(d)] = { "steam:294100": m };
  }
  return { totals: {}, days, since: Date.now() / 1000 - 330 * 86400 };
}

export function usePlayLog() {
  const [log, setLog] = useState<PlayLog | null>(null);
  useEffect(() => {
    if (!inTauri()) return setLog(sampleLog());
    readPlayLog()
      .then(setLog)
      .catch(() => {});
  }, []);
  return log;
}

/** Monday of the week a date is in, at midnight. */
const monday = (d: Date) => {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
};

/** WEEKLY / MONTHLY play time, from the hub's own day-by-day log. */
export function PlayTimeCharts() {
  const log = usePlayLog();
  const [by, setBy] = useState<"week" | "month">("week");
  const cols: Column[] = useMemo(() => {
    if (!log) return [];
    const per = minutesByDay(log);
    const now = new Date();
    if (by === "week") {
      const start = monday(now);
      return Array.from({ length: 12 }, (_, k) => {
        const from = new Date(start);
        from.setDate(from.getDate() - (11 - k) * 7);
        const to = new Date(from);
        to.setDate(to.getDate() + 7);
        const [a, b] = [dayKey(from), dayKey(to)];
        const v = per.filter(([d]) => d >= a && d < b).reduce((n, [, m]) => n + m, 0);
        const label = from.toLocaleDateString(undefined, { day: "numeric", month: "short" });
        return { key: a, label, v, tip: `Week of ${label}` };
      });
    }
    return Array.from({ length: 12 }, (_, k) => {
      const m = new Date(now.getFullYear(), now.getMonth() - (11 - k), 1);
      const prefix = dayKey(m).slice(0, 7);
      const v = per.filter(([d]) => d.startsWith(prefix)).reduce((n, [, mins]) => n + mins, 0);
      return { key: prefix, label: m.toLocaleDateString(undefined, { month: "short" }), v, tip: m.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
    });
  }, [log, by]);
  const since = log ? new Date(log.since * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <section className="terminal solid flex flex-col gap-3 p-4" aria-label="Play time over time">
      <div className="flex items-center gap-2">
        <div className="side-label">Play time</div>
        <SmallButton className="ml-auto w-24" selected={by === "week"} onClick={() => setBy("week")}>
          Weekly
        </SmallButton>
        <SmallButton className="w-24" selected={by === "month"} onClick={() => setBy("month")}>
          Monthly
        </SmallButton>
      </div>
      {log ? (
        <ColumnChart
          title={by === "week" ? "Hours played per week" : "Hours played per month"}
          note={`last 12 ${by === "week" ? "weeks" : "months"} · counted since ${since}`}
          columns={cols}
          fmt={(m) => (m === 0 ? "0" : axisHrs(m))}
          unit="Hours"
        />
      ) : (
        <p className="text-[12px] text-steel-3">The hub starts counting your play time per day from now on. Check back after you've played a bit.</p>
      )}
    </section>
  );
}

/** Wrapped extras for the year: days you played, longest run of days, busiest month. */
export function yearFacts(log: PlayLog | null, year: number) {
  if (!log) return null;
  const days = minutesByDay(log)
    .filter(([d, m]) => d.startsWith(`${year}-`) && m > 0)
    .map(([d]) => d)
    .sort();
  let best = 0;
  let run = 0;
  let prev = "";
  for (const d of days) {
    const p = new Date(`${d}T12:00:00`);
    p.setDate(p.getDate() - 1);
    run = prev === dayKey(p) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const months = new Map<string, number>();
  for (const [d, m] of minutesByDay(log)) if (d.startsWith(`${year}-`)) months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) ?? 0) + m);
  const top = [...months.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    days: days.length,
    streak: best,
    busiest: top ? `${new Date(`${top[0]}-01T12:00:00`).toLocaleDateString(undefined, { month: "long" })} (${hrs(top[1])})` : "–",
  };
}
