import { useMemo, useState } from "react";
import type { LoadOrder } from "../../lib/backend";

/**
 * A Bethesda load order, read-only: each plugin with its masters, and plain warnings for
 * missing masters, masters loading too late, and what LOOT's masterlist says.
 * Sorting stays with LOOT; switching plugins stays with the mod manager.
 */
export function LoadOrderList({ order }: { order: LoadOrder }) {
  const [only, setOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const problems = order.plugins.filter((p) => p.warnings.length > 0).length;
  const active = order.plugins.filter((p) => p.active).length;
  const rows = useMemo(() => order.plugins.map((p, i) => ({ p, i })).filter(({ p }) => !only || p.warnings.length || p.notes.length), [order, only]);
  const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
  return (
    <div className="flex min-h-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3 text-[12px]">
        <span className="text-steel-3">
          {active} of {order.plugins.length} plugins on · {order.source}
        </span>
        <span className={problems ? "text-brass-4" : "text-ok"}>{problems ? `${problems} plugin${problems === 1 ? "" : "s"} with problems` : "No problems found"}</span>
        <label className="ml-auto flex items-center gap-1.5 text-steel-3">
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Only show problems and notes
        </label>
      </div>
      {!order.loot && <div className="text-[11px] text-steel-3">Install LOOT and open it once to add its notes (dirty plugins, clashes, missing patches) here.</div>}
      <ul className="well divide-y divide-ink" aria-label="Load order">
        {rows.map(({ p, i }) => {
          // Load order numbers count active, non-light plugins (light ones share FE).
          const slot = !p.active ? "" : p.light ? "FE" : hex(order.plugins.slice(0, i + 1).filter((x) => x.active && !x.light).length - 1);
          const bad = p.warnings.length > 0;
          return (
            <li key={p.name} className={p.active ? "" : "opacity-55"}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-1 text-left"
                onClick={() => setOpen(open === p.name ? null : p.name)}
                aria-expanded={open === p.name}
              >
                <span className="w-6 font-mono text-[11px] text-steel-3">{slot}</span>
                <span className={`min-w-0 flex-1 truncate text-[12px] ${p.master ? "text-brass-4" : "text-bone"}`}>{p.name}</span>
                {p.light && <span className="text-[10px] text-steel-3">light</span>}
                {p.notes.length > 0 && <span className="text-[10px] text-steel-3">note</span>}
                {bad && <span className="text-[11px] text-brass-4">⚠ {p.warnings.length}</span>}
              </button>
              {(open === p.name || (bad && only)) && (
                <div className="flex flex-col gap-0.5 px-12 pb-2 text-[11px]">
                  {p.warnings.map((w) => (
                    <span key={w} className="text-brass-4">
                      {w}
                    </span>
                  ))}
                  {p.notes.map((n) => (
                    <span key={n} className="text-steel-3">
                      LOOT: {n}
                    </span>
                  ))}
                  {p.masters.length > 0 && <span className="text-steel-3">Masters: {p.masters.join(", ")}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Files more than one mod provides: the higher one in Mod Organizer's list wins. */
export function OverlapList({ overlaps, same }: { overlaps: LoadOrder["overlaps"]; same?: boolean }) {
  if (!overlaps.length) return <div className="text-[12px] text-ok">No two mods give the same file.</div>;
  return (
    <ul className="well divide-y divide-ink" aria-label="Overlapping files">
      {overlaps.map((o) => (
        <li key={o.winner + o.loser} className="px-3 py-1 text-[12px]" title={`For example ${o.example}`}>
          {same ? (
            <>
              <span className="text-bone">{o.winner}</span> <span className="text-steel-3">and</span> <span className="text-bone">{o.loser}</span>{" "}
              <span className="text-steel-3">both have</span> {o.files === 1 ? o.example : `${o.files} of the same .dll files`}
            </>
          ) : (
            <>
              <span className="text-bone">{o.winner}</span> <span className="text-steel-3">replaces</span> {o.files.toLocaleString()} file{o.files === 1 ? "" : "s"}{" "}
              <span className="text-steel-3">from</span> <span className="text-bone">{o.loser}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
