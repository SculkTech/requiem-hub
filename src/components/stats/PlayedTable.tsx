import { useMemo, useState } from "react";
import type { Game } from "../../lib/types";
import { saveTextFile } from "../../lib/backend";

type Col = "title" | "store" | "playtime" | "last" | "ach";
type Row = { game: Game; store: string; minutes: number; last: number; ach: [number, number] | null };

const DAY = 86400;
const hrs = (m: number) => (m < 60 ? `${m} min` : `${Math.round(m / 60).toLocaleString()} h`);
const pct = (a: [number, number]) => Math.round((a[0] / a[1]) * 100);

/** CSV cell: quoted when it holds a comma, quote or line break. */
const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * Every played game as a table: search, store filter, "not played in 6+ months",
 * sortable columns, playtime bars, achievements, CSV export. Click a row to open it in the Library.
 */
export function PlayedTable({
  games,
  storeOf,
  achievements,
  onOpen,
}: {
  games: Game[];
  storeOf: (g: Game) => string;
  achievements: Record<string, [number, number]> | null;
  onOpen: (gameId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [store, setStore] = useState("all");
  const [stale, setStale] = useState(false);
  const [sort, setSort] = useState<{ col: Col; desc: boolean }>({ col: "playtime", desc: true });
  const [note, setNote] = useState("");

  const all: Row[] = useMemo(
    () =>
      games.map((g) => ({
        game: g,
        store: storeOf(g),
        minutes: g.playtimeMinutes ?? 0,
        last: g.lastPlayed ?? 0,
        ach: g.source === "steam" ? (achievements?.[g.nativeId] ?? null) : null,
      })),
    [games, storeOf, achievements],
  );
  const stores = useMemo(() => [...new Set(all.map((r) => r.store))].sort(), [all]);
  const max = Math.max(1, ...all.map((r) => r.minutes));

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff = Date.now() / 1000 - 182 * DAY;
    const out = all.filter((r) => (!q || `${r.game.title} ${r.store}`.toLowerCase().includes(q)) && (store === "all" || r.store === store) && (!stale || r.last < cutoff));
    const key = (r: Row): number | string => {
      switch (sort.col) {
        case "title":
          return r.game.title.toLowerCase();
        case "store":
          return r.store.toLowerCase();
        case "playtime":
          return r.minutes;
        case "last":
          return r.last;
        case "ach":
          return r.ach ? r.ach[0] / r.ach[1] : -1;
      }
    };
    return out.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      const c = x < y ? -1 : x > y ? 1 : 0;
      return sort.desc ? -c : c;
    });
  }, [all, query, store, stale, sort]);

  const head = (col: Col, label: string, right = false) => {
    const on = sort.col === col;
    return (
      <th className={`font-normal ${right ? "text-right" : ""}`} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          className={`hover:text-bone ${on ? "text-brass-4" : ""}`}
          // Names and stores start A→Z; numbers start biggest first.
          onClick={() => setSort(on ? { col, desc: !sort.desc } : { col, desc: col !== "title" && col !== "store" })}
        >
          {label}
          {on ? (sort.desc ? " ▼" : " ▲") : ""}
        </button>
      </th>
    );
  };

  const exportCsv = () => {
    const lines = [
      ["Game", "Store", "Playtime (hours)", "Last played", "Achievements unlocked", "Achievements total"].join(","),
      ...rows.map((r) =>
        [
          cell(r.game.title),
          cell(r.store),
          (r.minutes / 60).toFixed(1),
          r.last ? new Date(r.last * 1000).toISOString().slice(0, 10) : "",
          r.ach ? r.ach[0] : "",
          r.ach ? r.ach[1] : "",
        ].join(","),
      ),
    ];
    saveTextFile("requiem-hub-playtime.csv", lines.join("\r\n") + "\r\n")
      .then((saved) => setNote(saved ? `Saved ${rows.length} games.` : ""))
      .catch((e) => setNote(String(e)));
  };

  const totalShown = rows.reduce((a, r) => a + r.minutes, 0);
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="field w-64" placeholder="Search games or stores…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search played games" />
        <select className="field w-40" value={store} onChange={(e) => setStore(e.target.value)} aria-label="Store">
          <option value="all">All stores</option>
          {stores.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-steel-3">
          <input type="checkbox" checked={stale} onChange={(e) => setStale(e.target.checked)} />
          Not played in 6+ months
        </label>
        <span className="text-steel-3">
          {rows.length} of {all.length} games · {hrs(totalShown)}
        </span>
        <button type="button" className="ml-auto text-steel-3 hover:text-bone" onClick={exportCsv} title="Save this table (as filtered) as a spreadsheet file">
          Export CSV
        </button>
      </div>
      {note && <p className="mt-1 text-steel-3">{note}</p>}
      <table className="mt-3 w-full text-left">
        <thead className="text-steel-3">
          <tr>
            {head("title", "Game")}
            {head("store", "Store")}
            {head("playtime", "Playtime", true)}
            {head("ach", "Achievements", true)}
            {head("last", "Last played", true)}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="py-2 text-steel-3">
                No games match.
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr
              key={r.game.id}
              className="cursor-pointer border-t border-[var(--ae-rim)] hover:bg-[var(--color-face-hover)]"
              onClick={() => onOpen(r.game.id)}
              title="Open in the Library"
            >
              <td className="py-1 text-bone">{r.game.title}</td>
              <td className="text-steel-3">{r.store}</td>
              <td className="relative w-40 text-right">
                <span
                  className="absolute inset-y-[5px] left-0 rounded-r-[3px] bg-[var(--color-brass-3)] opacity-25"
                  style={{ width: `${(r.minutes / max) * 100}%` }}
                  aria-hidden="true"
                />
                <span className="relative pr-1">{hrs(r.minutes)}</span>
              </td>
              <td className="text-right text-steel-3">{r.ach ? `${r.ach[0]} / ${r.ach[1]} · ${pct(r.ach)}%` : achievements ? "—" : ""}</td>
              <td className="text-right text-steel-3">{r.last ? new Date(r.last * 1000).toLocaleDateString() : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
