import { useEffect, useState } from "react";
import { timeToBeat, type TimeToBeat as Ttb } from "../../lib/backend";

const h = (s: number) => (s ? `${Math.max(1, Math.round(s / 3600))} h` : "–");

/** How long to beat (IGDB). Hidden when there's no IGDB key or no data. */
export function TimeToBeat({ gameId }: { gameId: string }) {
  const [t, setT] = useState<Ttb | null>(null);
  useEffect(() => {
    let live = true;
    setT(null);
    timeToBeat(gameId)
      .then((x) => live && setT(x))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [gameId]);
  if (!t || !(t.hastily || t.normally || t.completely)) return null;
  return (
    <section className="flex flex-col gap-1" aria-label="Time to beat">
      <div className="side-label">Time to beat</div>
      <div className="grid grid-cols-3 gap-2 text-center" title={`From ${t.count} players on IGDB`}>
        {(
          [
            ["Story", t.hastily],
            ["Story + extras", t.normally],
            ["Everything", t.completely],
          ] as const
        ).map(([label, s]) => (
          <div key={label} className="terminal px-2 py-1.5">
            <div className="text-[15px] font-semibold text-bone">{h(s)}</div>
            <div className="text-[10px] uppercase tracking-wider text-steel-3">{label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
