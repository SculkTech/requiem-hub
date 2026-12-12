import type { Game } from "../../lib/types";
import { Cover } from "./art";
import { FavGear } from "./GameDetails";
import { LinuxBadge } from "./LinuxBadge";

/** Drag-and-drop data type for a game being moved. */
export const DRAG = "application/x-requiem-game";

/** One game cover with its name. Drag it onto a collection or folder in the left list to file it. */
export function GameTile({
  game,
  selected,
  fav,
  onSelect,
  onPlay,
  label = true,
  className = "",
}: {
  game: Game;
  selected?: boolean;
  fav?: boolean;
  onSelect: () => void;
  onPlay: () => void;
  label?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={game.title}
      data-game={game.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, game.id);
        e.dataTransfer.effectAllowed = "copyMove";
      }}
      onClick={onSelect}
      onDoubleClick={onPlay}
      style={{ contentVisibility: "auto", containIntrinsicSize: "130px 230px" }}
      className={`slot game-tile block w-full text-left ${selected ? "selected" : ""} ${className}`}
    >
      <div className={`relative ${game.installed ? "" : "opacity-45 grayscale"}`}>
        <Cover game={game} />
        {fav && <FavGear />}
        {game.source === "steam" && <LinuxBadge appId={game.nativeId} tile />}
      </div>
      {label && <div className="truncate px-2 py-1.5 text-[12px] text-bone">{game.title}</div>}
    </button>
  );
}
