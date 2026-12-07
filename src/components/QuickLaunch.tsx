import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Game } from "../lib/types";
import { errorText, gameLaunch } from "../lib/backend";
import { Cover } from "./library/art";

/** Rough match: every typed word appears in the title (any order). Starts-with ranks first. */
function score(title: string, q: string) {
  const t = title.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => t.includes(w))) return -1;
  return (t.startsWith(words[0] ?? "") ? 2 : 0) + (t.includes(q.toLowerCase()) ? 1 : 0);
}

/**
 * Ctrl+K: type part of a game's name, Enter plays it. Shift+Enter (or Alt+Enter) opens it
 * in the Library instead. Arrow keys move, Esc closes.
 */
export function QuickLaunch({ games, onClose, onOpen, onError }: { games: Game[]; onClose: () => void; onOpen: (id: string) => void; onError: (m: string) => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const list = useMemo(() => {
    if (!q.trim()) return [...games].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0)).slice(0, 8);
    return games
      .map((g) => ({ g, s: score(g.title, q.trim()) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s || (b.g.lastPlayed ?? 0) - (a.g.lastPlayed ?? 0))
      .slice(0, 8)
      .map((x) => x.g);
  }, [games, q]);
  useEffect(() => setI(0), [q]);
  const go = (g: Game | undefined, open: boolean) => {
    if (!g) return;
    onClose();
    if (open || !(g.installed || g.launch.type === "uri")) onOpen(g.id);
    else gameLaunch(g.id).catch((e) => onError(errorText(e)));
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink/60 pt-[14vh]" onClick={onClose}>
      <div className="pop-in terminal solid flex h-fit w-[560px] max-w-[92vw] flex-col gap-2 p-3" role="dialog" aria-label="Quick launch" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <Search size={18} className="text-brass-4" />
          <input
            ref={box}
            className="field flex-1 text-[15px]"
            placeholder="Type a game's name, Enter to play"
            value={q}
            aria-label="Game name"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setI((n) => Math.min(list.length - 1, n + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setI((n) => Math.max(0, n - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(list[i], e.shiftKey || e.altKey);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
          />
        </div>
        <ul className="flex flex-col gap-[2px]">
          {list.map((g, n) => (
            <li key={g.id}>
              <button type="button" className={`quick-row ${n === i ? "on" : ""}`} onMouseEnter={() => setI(n)} onClick={(e) => go(g, e.shiftKey)}>
                <span className="w-16 shrink-0 overflow-hidden rounded-[3px]">
                  <Cover game={g} wide mini />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-bone">{g.title}</span>
                  <span className="block truncate text-[11px] text-steel-3">{g.installed ? (g.subtitle ?? "Installed") : "Not installed: opens in the Library"}</span>
                </span>
                {n === i && <span className="pixel text-[10px] text-brass-4">{g.installed || g.launch.type === "uri" ? "Enter: play" : "Enter: open"}</span>}
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-2 text-[12px] text-steel-3">No game matches "{q}".</li>}
        </ul>
        <div className="text-[11px] text-steel-3">↑ ↓ to move · Enter to play · Shift+Enter to open in the Library · Esc to close</div>
      </div>
    </div>
  );
}
