import { useEffect, useState } from "react";
import { errorText, steamAchievements, type Achievements } from "../../lib/backend";

/** Your Steam achievements for a game: progress bar, newest unlocks, everything on demand. */
export function AchievementsBox({ appId }: { appId: string }) {
  const [a, setA] = useState<Achievements | null>(null);
  const [problem, setProblem] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setA(null);
    setProblem("");
    setAll(false);
    steamAchievements(appId)
      .then((r) => live && setA(r))
      .catch((e) => live && setProblem(errorText(e)));
    return () => {
      live = false;
    };
  }, [appId]);
  if (problem) {
    // No key yet: one quiet hint. Other failures (game has no achievements): show nothing.
    return problem.includes("API key") && problem.includes("Settings") ? <p className="text-[11px] text-steel-3">Achievements: {problem}</p> : null;
  }
  if (!a || a.total === 0) return null;
  const pct = Math.round((a.unlocked / a.total) * 100);
  const shown = all ? a.items : a.items.slice(0, 10);
  return (
    <section className="flex flex-col gap-2" aria-label="Achievements">
      <div className="flex items-baseline justify-between">
        <div className="side-label">Achievements</div>
        <span className="text-[11px] text-steel-3">
          {a.unlocked} of {a.total} · {pct}%
        </span>
      </div>
      <div className="h-[6px] overflow-hidden rounded-full bg-[var(--ae-track)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brass-3" style={{ width: `${pct}%` }} />
      </div>
      <div className={all ? "flex flex-col gap-1" : "flex flex-wrap gap-[4px]"}>
        {shown.map((x, i) =>
          all ? (
            <div key={`${x.name}:${i}`} className={`flex items-center gap-2 ${x.unlocked ? "" : "opacity-60"}`}>
              <Icon a={x} />
              <div className="min-w-0">
                <div className="truncate text-[12px] text-bone">{x.name}</div>
                <div className="truncate text-[11px] text-steel-3">{x.description}</div>
              </div>
            </div>
          ) : (
            <span key={`${x.name}:${i}`} title={`${x.name}: ${x.description}${x.unlocked ? "" : " (locked)"}`} className={x.unlocked ? "" : "opacity-50"}>
              <Icon a={x} />
            </span>
          ),
        )}
      </div>
      <button type="button" className="self-start text-[11px] text-steel-3 hover:text-bone" onClick={() => setAll(!all)}>
        {all ? "Show less" : "Show all"}
      </button>
    </section>
  );
}

function Icon({ a }: { a: { icon: string | null; name: string; unlocked: boolean } }) {
  return a.icon ? (
    <img src={a.icon} alt="" loading="lazy" className="block h-9 w-9 shrink-0 rounded-[4px]" />
  ) : (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] text-[14px] ${a.unlocked ? "bg-brass-2 text-ink" : "bg-[var(--ae-slot)] text-steel-3"}`}>
      {a.name.slice(0, 1)}
    </span>
  );
}
