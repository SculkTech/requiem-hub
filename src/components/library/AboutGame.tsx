import { useEffect, useState } from "react";
import { steamAppInfo, type AppInfo } from "../../lib/backend";

/** What the game is, from its Steam store page: blurb, genres, maker, release date, screenshots. */
export function AboutGame({ appId }: { appId: string }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setInfo(null);
    if (appId) steamAppInfo(appId).then((i) => live && setInfo(i));
    return () => {
      live = false;
    };
  }, [appId]);
  if (!info || (!info.description && info.screenshots.length === 0)) return null;
  return (
    <section className="flex flex-col gap-2" aria-label="About this game">
      {info.description && <p className="text-[12px] leading-relaxed text-bone/90">{info.description}</p>}
      {info.genres.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {info.genres.slice(0, 5).map((g) => (
            <span key={g} className="border border-[var(--ae-rim)] bg-[var(--ae-slot)] px-2 py-[2px] text-[11px] text-steel-3">
              {g}
            </span>
          ))}
        </div>
      )}
      {(info.developers.length > 0 || info.released) && (
        <div className="text-[11px] text-steel-3">{[info.developers.slice(0, 2).join(", "), info.released].filter(Boolean).join(" · ")}</div>
      )}
      {info.screenshots.length > 0 && (
        <div className="grid grid-cols-2 gap-[4px]">
          {info.screenshots.slice(0, 4).map(([thumb, full]) => (
            <button key={thumb} type="button" className="slot overflow-hidden" onClick={() => setBig(full)} aria-label="View screenshot">
              <img src={thumb} alt="" loading="lazy" className="block aspect-video w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {big && (
        <button type="button" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-8" onClick={() => setBig(null)} aria-label="Close screenshot">
          <img src={big} alt="" className="max-h-full max-w-full border-2 border-[var(--ae-rim)]" />
        </button>
      )}
    </section>
  );
}
