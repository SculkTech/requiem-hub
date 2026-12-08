import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import type { Game } from "../../lib/types";
import { coverSrc } from "../../lib/backend";
import { newId, SMART_DEFAULT, type Collection } from "../../lib/userdata";
import { Cover } from "./art";
import { SteamImport } from "./SteamImport";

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
 * COLLECTIONS: every collection and folder as a big tile (like Steam's collections page),
 * with a first tile to make a new collection.
 */
export function CollectionsView(props: {
  views: CollView[];
  art: Record<string, string>;
  collections: Collection[];
  onCollections: (c: Collection[]) => void;
  onOpen: (id: string) => void;
}) {
  const [naming, setNaming] = useState<string | null>(null);
  const [smart, setSmart] = useState(false);
  const create = () => {
    const name = (naming ?? "").trim().slice(0, 48);
    setNaming(null);
    if (!name) return;
    const id = newId();
    props.onCollections([...props.collections, { id, name, games: [], ...(smart && { rule: SMART_DEFAULT }) }]);
    props.onOpen(`c:${id}`);
  };
  return (
    <div className="home min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="home-head px-1">
        <span className="home-title">Your Collections</span>
        <span className="home-rule" />
        <SteamImport collections={props.collections} onCollections={props.onCollections} />
      </div>
      <div className="stagger grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-[16px] p-1">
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
          <>
            {[false, true].map((sm) => (
              <button
                key={String(sm)}
                type="button"
                className="coll-tile coll-new"
                onClick={() => {
                  setSmart(sm);
                  setNaming("");
                }}
                title={sm ? "Games are picked for you by a rule (store, play time, tag, installed) and stay up to date" : undefined}
              >
                {sm ? <Sparkles size={34} /> : <Plus size={34} />}
                <span className="pixel text-center text-[12px] tracking-widest">{sm ? "Create a smart collection" : "Create a new collection"}</span>
              </button>
            ))}
          </>
        )}
        {props.views.map((v) => (
          <CollectionTile key={v.id} c={v} image={props.art[v.id]} onOpen={() => props.onOpen(v.id)} />
        ))}
      </div>
    </div>
  );
}
