import { useEffect, useMemo, useState } from "react";
import type { Game } from "../../lib/types";
import { errorText, steamOwnedOf, type Friend } from "../../lib/backend";
import { Modal } from "../Modal";
import { SmallButton } from "../Slab";
import { Cover } from "./art";

const hours = (m?: number | null) => (m ? `${Math.round(m / 60)} h` : "");

/** Steam games you and a friend both own, most played (by you) first. Click one to select it. */
export function SharedGames({ friend, games, onClose, onPick }: { friend: Friend; games: Game[]; onClose: () => void; onPick: (gameId: string) => void }) {
  const [theirs, setTheirs] = useState<Set<string> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    steamOwnedOf(friend.steamid ?? "")
      .then((ids) => live && setTheirs(new Set(ids)))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [friend.steamid]);
  const both = useMemo(
    () => (theirs ? games.filter((g) => g.source === "steam" && theirs.has(g.nativeId)).sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0)) : []),
    [games, theirs],
  );
  return (
    <Modal label={`Games you and ${friend.name} both own`} onClose={onClose} className="w-[760px]">
      <div className="flex items-center gap-3">
        <div className="pixel text-[14px] text-brass-4">
          You and {friend.name}
          {theirs ? ` · ${both.length} games in common` : ""}
        </div>
        <SmallButton className="ml-auto w-24" onClick={onClose}>
          Close
        </SmallButton>
      </div>
      {error && <div className="text-[12px] text-steel-3">{error}</div>}
      {!theirs && !error && <div className="text-[12px] text-steel-3">Asking Steam…</div>}
      {theirs && both.length === 0 && <div className="text-[12px] text-steel-3">No Steam games in common.</div>}
      <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-[8px] overflow-y-auto p-1">
        {both.map((g) => (
          <button key={g.id} type="button" className="slot text-left" title={g.title} onClick={() => onPick(g.id)}>
            <div className={g.installed ? "" : "opacity-45 grayscale"}>
              <Cover game={g} />
            </div>
            <div className="truncate px-2 pt-1 text-[12px] text-bone">{g.title}</div>
            <div className="px-2 pb-1 text-[11px] text-steel-3">{hours(g.playtimeMinutes) || "Not played"}</div>
          </button>
        ))}
      </div>
    </Modal>
  );
}
