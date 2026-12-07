import { useEffect, useMemo, useState } from "react";
import { coverSrc, errorText, screenshotsList, screenshotsOpenFolder, type ShotGroup } from "../lib/backend";
import { PageHeader, RowButton, SmallButton } from "../components/Slab";

const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const name = (g: ShotGroup) => g.title || (Number(g.appId) > 4_000_000_000 ? "Non-Steam game" : `Steam app ${g.appId}`);

/** Every Steam screenshot you've taken, by game, newest first. */
export function Gallery({ onError }: { onError: (m: string) => void }) {
  const [groups, setGroups] = useState<ShotGroup[] | null>(null);
  const [pick, setPick] = useState<string>("all");
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // Date range for one game's pictures ("YYYY-MM-DD", empty = no limit).
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const choose = (id: string) => {
    setPick(id);
    setFrom("");
    setTo("");
  };
  const q = query.trim().toLowerCase();
  const listed = (groups ?? []).filter((g) => !q || name(g).toLowerCase().includes(q));

  useEffect(() => {
    screenshotsList()
      .then(setGroups)
      .catch((e) => {
        setGroups([]);
        onError(errorText(e));
      });
  }, [onError]);

  const shots = useMemo(() => {
    const gs = (groups ?? []).filter((g) => pick === "all" || g.appId === pick);
    // Local midnight at the start of "from" and the end of "to".
    const lo = pick !== "all" && from ? new Date(`${from}T00:00:00`).getTime() / 1000 : -Infinity;
    const hi = pick !== "all" && to ? new Date(`${to}T23:59:59`).getTime() / 1000 : Infinity;
    return gs
      .flatMap((g) => g.shots.map((s) => ({ ...s, group: g })))
      .filter((s) => s.taken >= lo && s.taken <= hi)
      .sort((a, b) => b.taken - a.taken);
  }, [groups, pick, from, to]);
  const total = (groups ?? []).reduce((n, g) => n + g.shots.length, 0);

  // Arrow keys step through the open picture; Esc closes it.
  useEffect(() => {
    if (open === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      else if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : Math.min(shots.length - 1, i + 1)));
      else if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, shots.length]);

  const current = open !== null ? shots[open] : undefined;

  return (
    <div className="flex h-full gap-4">
      <div className="flex w-[220px] shrink-0 flex-col gap-[4px] overflow-y-auto">
        <input className="field mb-1 w-full" placeholder="Search games…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search screenshot games" />
        <RowButton arrow={false} selected={pick === "all"} onClick={() => choose("all")}>
          <span className="flex w-full justify-between gap-3">
            <span>All games</span>
            <span className="text-steel-3">{total}</span>
          </span>
        </RowButton>
        {listed.length === 0 && q && <p className="px-2 py-1 text-[12px] text-steel-3">No games match.</p>}
        {listed.map((g) => (
          <RowButton key={g.appId} arrow={false} selected={pick === g.appId} onClick={() => choose(g.appId)}>
            <span className="flex w-full justify-between gap-2">
              <span className="truncate">{name(g)}</span>
              <span className="shrink-0 text-steel-3">{g.shots.length}</span>
            </span>
          </RowButton>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <PageHeader
          right={
            pick !== "all" ? (
              <div className="flex items-center gap-2 text-[12px] text-steel-3">
                <label className="flex items-center gap-1">
                  From
                  <input type="date" className="field w-36" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
                </label>
                <label className="flex items-center gap-1">
                  to
                  <input type="date" className="field w-36" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
                </label>
                {(from || to) && (
                  <SmallButton
                    onClick={() => {
                      setFrom("");
                      setTo("");
                    }}
                  >
                    All dates
                  </SmallButton>
                )}
                {groups?.find((g) => g.appId === pick)?.dir && (
                  <SmallButton onClick={() => screenshotsOpenFolder(groups.find((g) => g.appId === pick)!.dir).catch((e) => onError(errorText(e)))}>Open folder</SmallButton>
                )}
              </div>
            ) : undefined
          }
        >
          Screenshots
        </PageHeader>
        <div className="terminal flex-1 overflow-y-auto p-3">
          {groups === null && <p className="text-[12px] text-steel-3">Looking for screenshots…</p>}
          {groups !== null && total > 0 && shots.length === 0 && <p className="text-[12px] text-steel-3">No screenshots between those dates.</p>}
          {groups !== null && total === 0 && <p className="text-[12px] text-steel-3">No Steam screenshots yet. Press F12 in a Steam game to take one, and it will show up here.</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-[8px]">
            {shots.map((s, i) => (
              <button key={s.path} type="button" className="slot overflow-hidden text-left" onClick={() => setOpen(i)} title={`${name(s.group)} · ${when(s.taken)}`}>
                <img
                  src={coverSrc(s.thumb ?? s.path)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onLoad={(e) => e.currentTarget.classList.add("loaded")}
                  onError={(e) => {
                    // A missing thumbnail falls back to the full picture once.
                    const full = coverSrc(s.path);
                    if (s.thumb && full && e.currentTarget.src !== full) e.currentTarget.src = full;
                  }}
                  className="fade-img block aspect-video w-full bg-well object-cover"
                />
                {pick === "all" && <div className="truncate px-2 py-1 text-[11px] text-steel-3">{name(s.group)}</div>}
              </button>
            ))}
          </div>
        </div>
      </div>
      {current && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-8" role="dialog" aria-label="Screenshot" onClick={() => setOpen(null)}>
          <img src={coverSrc(current.path)} alt="" className="max-h-[85%] max-w-full rounded-md shadow-2xl" />
          <div className="flex items-center gap-4 text-[12px] text-bone" onClick={(e) => e.stopPropagation()}>
            <SmallButton disabled={open === 0} onClick={() => setOpen((i) => (i ?? 1) - 1)}>
              ‹ Newer
            </SmallButton>
            <span>
              {name(current.group)} · {when(current.taken)} · {(open ?? 0) + 1} of {shots.length}
            </span>
            <SmallButton disabled={open === shots.length - 1} onClick={() => setOpen((i) => (i ?? 0) + 1)}>
              Older ›
            </SmallButton>
          </div>
        </div>
      )}
    </div>
  );
}
