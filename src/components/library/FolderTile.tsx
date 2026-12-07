import { useState } from "react";
import type { Folder, Game } from "../../lib/types";
import { Cover } from "./art";
import { coverSrc } from "../../lib/backend";

/** Drag-and-drop data type for a game being moved. */
export const DRAG = "application/x-requiem-game";

/** A folder on the "home screen": up to four covers in a 2x2 grid, like a phone. Games can be dropped on it. */
export function FolderTile({ folder, games, image, onOpen, onDropGame }: { folder: Folder; games: Game[]; image?: string; onOpen: () => void; onDropGame: (id: string) => void }) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      title={`${folder.name} · ${games.length} games`}
      onClick={onOpen}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData(DRAG);
        if (id) onDropGame(id);
      }}
      className={`slot text-left ${over ? "scale-105 outline-2 outline-brass-3" : ""}`}
    >
      {image ? (
        <img src={coverSrc(image)} alt="" className="block aspect-[2/3] w-full bg-well object-cover" />
      ) : (
        <div className="grid aspect-[2/3] grid-cols-2 grid-rows-2 gap-[3px] bg-ink p-[6px]">
          {games.slice(0, 4).map((g) => (
            <div key={g.id} className="overflow-hidden">
              <Cover game={g} mini />
            </div>
          ))}
          {games.length === 0 && <div className="pixel col-span-2 row-span-2 flex items-center justify-center text-center text-[10px] text-steel-3">Drop games here</div>}
        </div>
      )}
      <div className="flex items-center gap-1 truncate px-2 py-1.5 text-[12px] text-brass-4">
        <span className="truncate">{folder.name}</span>
        <span className="ml-auto text-[11px] text-steel-3">{games.length}</span>
      </div>
    </button>
  );
}
