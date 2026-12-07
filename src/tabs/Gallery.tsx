import { useEffect, useMemo, useState } from "react";
import { coverSrc, errorText, screenshotsList, screenshotsOpenFolder, type ShotGroup } from "../lib/backend";
import { PageHeader, RowButton, SmallButton } from "../components/Slab";
import { ShotViewer } from "../components/ShotViewer";

const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const name = (g: ShotGroup) => g.title || (Number(g.appId) > 4_000_000_000 ? "Non-Steam game" : `Steam app ${g.appId}`);

/** Every Steam screenshot you've taken, by game, newest first. */
export function Gallery({ onError, onDiscord }: { onError: (m: string) => void; onDiscord: (note: string) => void }) {
  const [order, setOrder] = useState<"newest" | "most" | "name">("newest");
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
  const newest = (g: ShotGroup) => g.shots.reduce((m, s) => Math.max(m, s.taken), 0);
  const listed = (groups ?? [])
    .filter((g) => !q || name(g).toLowerCase().includes(q))
    .sort((a, b) => (order === "most" ? b.shots.length - a.shots.length : order === "name" ? name(a).localeCompare(name(b)) : newest(b) - newest(a)));

  useEffect(() => {
    screenshotsList()
      .then(setGroups)
      .catch((e) => {
        setGroups([]);
        onError(errorText(e));
      });
  }, [onError]);

  // In All games, sorting by count or name groups the pictures under each game.
  const rank = useMemo(() => new Map(listed.map((g, i) => [g.appId, i])), [listed]);
  const shots = useMemo(() => {
    const gs = (groups ?? []).filter((g) => pick === "all" || g.appId === pick);
    // Local midnight at the start of "from" and the end of "to".
    const lo = pick !== "all" && from ? new Date(`${from}T00:00:00`).getTime() / 1000 : -Infinity;
    const hi = pick !== "all" && to ? new Date(`${to}T23:59:59`).getTime() / 1000 : Infinity;
    return gs
      .flatMap((g) => g.shots.map((s) => ({ ...s, group: g })))
      .filter((s) => s.taken >= lo && s.taken <= hi)
      .sort((a, b) => (pick === "all" && order !== "newest" ? (rank.get(a.group.appId) ?? 0) - (rank.get(b.group.appId) ?? 0) : 0) || b.taken - a.taken);
  }, [groups, pick, from, to, order, rank]);
  const total = (groups ?? []).reduce((n, g) => n + g.shots.length, 0);

  /** A deleted picture leaves the list (and the viewer moves to the next one). */
  const removeShot = (path: string) => {
    setGroups((gs) => (gs ?? []).map((g) => ({ ...g, shots: g.shots.filter((s) => s.path !== path) })).filter((g) => g.shots.length > 0));
    setOpen((i) => (i === null ? null : shots.length <= 1 ? null : Math.min(i, shots.length - 2)));
  };

  return (
    <div className="flex h-full gap-4">
      <div className="flex w-[220px] shrink-0 flex-col gap-[4px] overflow-y-auto">
        <input className="field mb-1 w-full" placeholder="Search games…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search screenshot games" />
        <select className="field mb-1 w-full" value={order} onChange={(e) => setOrder(e.target.value as typeof order)} aria-label="Sort games">
          <option value="newest">Newest screenshot first</option>
          <option value="most">Most screenshots first</option>
          <option value="name">A to Z</option>
        </select>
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
            {shots.map((s, i) => [
              pick === "all" && order !== "newest" && (i === 0 || shots[i - 1].group.appId !== s.group.appId) && (
                <div key={`h-${s.group.appId}`} className="side-label col-span-full mt-2">
                  {name(s.group)}
                </div>
              ),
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
                {pick === "all" && order === "newest" && <div className="truncate px-2 py-1 text-[11px] text-steel-3">{name(s.group)}</div>}
              </button>,
            ])}
          </div>
        </div>
      </div>
      {open !== null && shots[open] && (
        <ShotViewer
          shots={shots.map((s) => ({ path: s.path, taken: s.taken, label: name(s.group) }))}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          onDeleted={removeShot}
          onError={onError}
          onShare={() => onDiscord("Screenshot copied. Click a Discord chat and press Ctrl+V to send it.")}
        />
      )}
    </div>
  );
}
