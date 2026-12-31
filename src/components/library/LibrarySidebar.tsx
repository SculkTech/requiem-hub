import { useState } from "react";
import { ChevronDown, ChevronRight, Download, Folder, Home, LayoutGrid, Search, Tag } from "lucide-react";
import type { Game } from "../../lib/types";
import { DRAG } from "./GameTile";

/** A group in the left list: a collection, folder, or built-in list. */
export type Group = { id: string; name: string; games: Game[]; kind: "builtin" | "collection" | "folder" | "tag" | "storetag" };
export type SourceOpt = { id: string; label: string; count: number };

/**
 * The Library's left side, like Steam's: Home and Collections buttons, a dropdown to
 * pick which launcher's games show, search, and every collection as a list you can fold.
 * Drop a game on a collection or folder to add it there.
 */
export function LibrarySidebar(props: {
  page: "home" | "collections" | "group";
  onHome: () => void;
  onCollections: () => void;
  source: string;
  sources: SourceOpt[];
  onSource: (s: string) => void;
  installedOnly: boolean;
  onInstalledOnly: (v: boolean) => void;
  query: string;
  onQuery: (q: string) => void;
  groups: Group[];
  openGroup: string | null;
  onOpenGroup: (id: string) => void;
  selectedId?: string;
  onSelect: (id: string) => void;
  onPlay: (g: Game) => void;
  onDropGame: (groupId: string, gameId: string) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(["fav"]));
  /** The Steam tags section starts folded: it can be long. */
  const [showStore, setShowStore] = useState(false);
  const firstStore = props.groups.find((g) => g.kind === "storetag")?.id;
  const [over, setOver] = useState<string | null>(null);
  const toggle = (id: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <aside className="lib-side terminal flex w-[280px] shrink-0 flex-col" aria-label="Library list">
      <div className="flex items-stretch gap-[6px] p-2">
        <button type="button" className={`lib-home ${props.page === "home" ? "on" : ""}`} onClick={props.onHome}>
          <Home size={16} /> Home
        </button>
        <button
          type="button"
          className={`lib-grid-btn ${props.page === "collections" ? "on" : ""}`}
          onClick={props.onCollections}
          title="Your collections"
          aria-label="Collections"
        >
          <LayoutGrid size={18} />
        </button>
      </div>
      <div className="flex items-center gap-[6px] px-2 pb-2">
        <select className="field min-w-0 flex-1" value={props.source} onChange={(e) => props.onSource(e.target.value)} aria-label="Which games to show">
          {props.sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({s.count})
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`lib-icon-btn ${props.installedOnly ? "on" : ""}`}
          onClick={() => props.onInstalledOnly(!props.installedOnly)}
          aria-pressed={props.installedOnly}
          title={props.installedOnly ? "Showing installed games only" : "Show installed games only"}
        >
          <Download size={16} />
        </button>
      </div>
      <label className="mx-2 mb-2 flex items-center gap-2 rounded-[6px] bg-[var(--ae-track)] px-2">
        <Search size={15} className="text-steel-3" />
        <input
          data-search
          className="w-full bg-transparent py-1.5 text-[13px] text-bone outline-none"
          placeholder="Search ( / )"
          value={props.query}
          onChange={(e) => props.onQuery(e.target.value)}
          aria-label="Search library"
        />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {props.groups.map((g) => {
          const installed = g.games.filter((x) => x.installed).length;
          const isOpen = open.has(g.id);
          const droppable = (g.kind !== "builtin" && g.kind !== "storetag") || g.id === "fav" || g.id === "playnext";
          return (
            <div key={g.id}>
              {g.id === firstStore && (
                <button type="button" className="side-label mt-3 flex w-full items-center gap-1 px-1 text-left" onClick={() => setShowStore(!showStore)} aria-expanded={showStore}>
                  {showStore ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Steam tags
                </button>
              )}
              {(g.kind !== "storetag" || showStore) && (
              <div
                className={`lib-group ${props.openGroup === g.id ? "on" : ""} ${over === g.id ? "drop" : ""}`}
                onDragOver={(e) => {
                  if (!droppable || !e.dataTransfer.types.includes(DRAG)) return;
                  e.preventDefault();
                  setOver(g.id);
                }}
                onDragLeave={() => setOver((o) => (o === g.id ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData(DRAG);
                  if (id) props.onDropGame(g.id, id);
                }}
              >
                <button
                  type="button"
                  className="p-1 text-steel-3 hover:text-bone"
                  onClick={() => toggle(g.id)}
                  aria-label={isOpen ? `Fold ${g.name}` : `Unfold ${g.name}`}
                  aria-expanded={isOpen}
                >
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => props.onOpenGroup(g.id)} title={`Open ${g.name}`}>
                  {g.kind === "folder" && <Folder size={12} className="mr-1 inline text-steel-3" />}
                  {(g.kind === "tag" || g.kind === "storetag") && <Tag size={12} className="mr-1 inline text-steel-3" />}
                  {g.name}
                  <span className="ml-1 text-steel-3">
                    ({installed}/{g.games.length})
                  </span>
                </button>
              </div>
              )}
              {isOpen && (g.kind !== "storetag" || showStore) &&
                g.games.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className={`lib-row ${x.id === props.selectedId ? "on" : ""} ${x.installed ? "" : "dim"}`}
                    onClick={() => props.onSelect(x.id)}
                    onDoubleClick={() => props.onPlay(x)}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData(DRAG, x.id)}
                    title={x.title}
                  >
                    <span className="truncate">{x.title}</span>
                  </button>
                ))}
              {isOpen && g.games.length === 0 && <div className="px-7 py-1 text-[11px] text-steel-3">Empty. Drag games here.</div>}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
