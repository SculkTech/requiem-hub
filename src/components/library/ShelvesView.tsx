import { ArrowDown, ArrowUp, X } from "lucide-react";
import type { Game } from "../../lib/types";
import { newId, type Shelf, type ShelfSource } from "../../lib/userdata";
import { Cover } from "./art";
import { FavGear } from "./GameDetails";
import { LinuxBadge } from "./LinuxBadge";

type Sort = NonNullable<Shelf["sort"]>;
const BY: Record<Sort, (a: Game, b: Game) => number> = {
  recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
  name: (a, b) => a.title.localeCompare(b.title),
  hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
};

/** Everything a shelf can show, with names. */
export type ShelfOption = { src: ShelfSource; name: string; games: Game[] };

/**
 * SHELVES: rows of games, like Steam's library home. Each shelf is a built-in list
 * (Recent, Play next, Favorites, All games, Installed, Uncategorized) or one of your
 * collections or folders. Add, remove, reorder and sort them.
 */
export function ShelvesView(props: {
  shelves: Shelf[];
  onShelves: (s: Shelf[]) => void;
  options: ShelfOption[];
  favorites: Set<string>;
  selectedId?: string;
  onSelect: (id: string) => void;
  onPlay: (g: Game) => void;
}) {
  const { shelves, onShelves } = props;
  const opt = (src: ShelfSource) => props.options.find((o) => o.src === src);
  const move = (i: number, d: number) => {
    const n = [...shelves];
    const [s] = n.splice(i, 1);
    n.splice(Math.max(0, Math.min(n.length, i + d)), 0, s);
    onShelves(n);
  };
  const unused = props.options.filter((o) => !shelves.some((s) => s.src === o.src));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-2">
      {shelves.map((s, i) => {
        const o = opt(s.src);
        if (!o) return null;
        const list = s.src === "recent" && !s.sort ? o.games : [...o.games].sort(BY[s.sort ?? "recent"]);
        return (
          <section key={s.id} className="terminal flex flex-col" aria-label={o.name}>
            <div className="terminal-bar gap-2">
              <span className="pixel text-[12px]">
                {o.name} <span className="text-steel-3">({o.games.length})</span>
              </span>
              <select
                className="field ml-auto w-32"
                value={s.sort ?? "recent"}
                aria-label={`Sort ${o.name}`}
                onChange={(e) => onShelves(shelves.map((x) => (x.id === s.id ? { ...x, sort: e.target.value as Sort } : x)))}
              >
                <option value="recent">Recent</option>
                <option value="name">A to Z</option>
                <option value="hours">Most played</option>
              </select>
              <button type="button" className="p-1 text-steel-3 hover:text-bone disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move shelf up">
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="p-1 text-steel-3 hover:text-bone disabled:opacity-30"
                disabled={i === shelves.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Move shelf down"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="p-1 text-steel-3 hover:text-bone"
                onClick={() => onShelves(shelves.filter((x) => x.id !== s.id))}
                title="Remove this shelf"
                aria-label="Remove shelf"
              >
                <X size={14} />
              </button>
            </div>
            {list.length === 0 ? (
              <div className="p-3 text-[12px] text-steel-3">{s.src === "playnext" ? "Nothing queued. Press Play next on a game to add it here." : "No games here yet."}</div>
            ) : (
              <div className="shelf-row p-2">
                {list.slice(0, 300).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    title={g.title}
                    className={`slot text-left ${g.id === props.selectedId ? "selected" : ""}`}
                    onClick={() => props.onSelect(g.id)}
                    onDoubleClick={() => props.onPlay(g)}
                    style={{ contentVisibility: "auto", containIntrinsicSize: "120px 210px" }}
                  >
                    <div className={`relative ${g.installed ? "" : "opacity-45 grayscale"}`}>
                      <Cover game={g} />
                      {props.favorites.has(g.id) && <FavGear />}
                      {g.source === "steam" && <LinuxBadge appId={g.nativeId} tile />}
                    </div>
                    <div className="truncate px-2 py-1 text-[12px] text-bone">{g.title}</div>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-[8px] pb-2">
        <select
          className="field w-64"
          value=""
          aria-label="Add a shelf"
          onChange={(e) => {
            const src = e.target.value as ShelfSource;
            if (src) onShelves([...shelves, { id: newId(), src }]);
          }}
        >
          <option value="">+ Add a shelf…</option>
          {unused.map((o) => (
            <option key={o.src} value={o.src}>
              {o.name}
            </option>
          ))}
        </select>
        {shelves.length === 0 && <span className="text-[12px] text-steel-3">No shelves. Add one to start.</span>}
      </div>
    </div>
  );
}
