import { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import type { Game } from "../../lib/types";
import { coverSrc } from "../../lib/backend";
import { newId, type Collection } from "../../lib/userdata";
import { Cover } from "./art";

/** A collection as the page shows it: your own ones plus Favorites and Play next. */
export type CollView = { id: string; name: string; games: Game[]; builtin?: boolean };

/** A square tile: your picture, or a tilted collage of the games' covers, with the name on top. */
export function CollectionTile({ c, image, onOpen }: { c: CollView; image?: string; onOpen: () => void }) {
  return (
    <button type="button" className="coll-tile" onClick={onOpen} title={`${c.name} · ${c.games.length} games`}>
      {image ? (
        <img src={coverSrc(image)} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="coll-collage" aria-hidden="true">
          {c.games.slice(0, 12).map((g) => (
            <div key={g.id} className="overflow-hidden rounded-[4px]">
              <Cover game={g} mini />
            </div>
          ))}
        </div>
      )}
      <div className="coll-shade" style={image ? { opacity: 0.35 } : undefined} />
      <div className="coll-name">
        <span className="text-[15px] leading-tight">{c.name}</span>
        <span className="text-[13px] font-normal tracking-[0.2em] opacity-90">( {c.games.length} )</span>
      </div>
    </button>
  );
}

/**
 * COLLECTIONS: every collection as a big tile (like Steam's collections page), a tile to make a
 * new one, and a list down the left you can fold open to see each collection's games.
 */
export function CollectionsView(props: {
  views: CollView[];
  art: Record<string, string>;
  collections: Collection[];
  onCollections: (c: Collection[]) => void;
  onOpen: (id: string) => void;
  onSelectGame: (id: string) => void;
  selectedId?: string;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(props.views.slice(0, 1).map((v) => v.id)));
  const [naming, setNaming] = useState<string | null>(null);
  const toggle = (id: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const create = () => {
    const name = (naming ?? "").trim().slice(0, 48);
    setNaming(null);
    if (!name) return;
    const id = newId();
    props.onCollections([...props.collections, { id, name, games: [] }]);
    props.onOpen(id);
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-3">
      <aside className="terminal flex w-[260px] shrink-0 flex-col" aria-label="Collections list">
        <div className="terminal-bar">
          <span className="pixel text-[12px]">Collections · {props.views.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1">
          {props.views.map((v) => (
            <div key={v.id}>
              <button
                type="button"
                className="flex w-full items-center gap-1 px-1 py-1 text-left text-[12px] uppercase tracking-wider text-brass-4 hover:text-bone"
                onClick={() => toggle(v.id)}
              >
                {open.has(v.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="truncate">{v.name}</span>
                <span className="text-steel-3">({v.games.length})</span>
              </button>
              {open.has(v.id) &&
                v.games.map((g) => (
                  <button key={g.id} type="button" className={`track-row ${g.id === props.selectedId ? "on" : ""}`} onClick={() => props.onSelectGame(g.id)} title={g.title}>
                    <span className={`block truncate pl-5 ${g.installed ? "" : "opacity-55"}`}>{g.title}</span>
                  </button>
                ))}
            </div>
          ))}
        </div>
      </aside>
      <div className="terminal flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="terminal-bar">
          <span className="pixel text-[12px]">Your collections</span>
        </div>
        <div className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[14px] overflow-y-auto p-3">
          {naming !== null ? (
            <div className="coll-tile coll-new p-3">
              <input
                className="field w-full"
                autoFocus
                maxLength={48}
                placeholder="Collection name"
                aria-label="New collection name"
                value={naming}
                onChange={(e) => setNaming(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") create();
                  if (e.key === "Escape") setNaming(null);
                }}
                onBlur={create}
              />
              <span className="text-[11px] text-steel-3">Enter to make it</span>
            </div>
          ) : (
            <button type="button" className="coll-tile coll-new" onClick={() => setNaming("")}>
              <Plus size={34} />
              <span className="pixel text-center text-[12px] tracking-widest">Create a new collection</span>
            </button>
          )}
          {props.views.map((v) => (
            <CollectionTile key={v.id} c={v} image={props.art[`collection:${v.id}`]} onOpen={() => props.onOpen(v.id)} />
          ))}
        </div>
      </div>
    </div>
  );
}
