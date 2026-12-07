import { useEffect, useState } from "react";
import { keysStatus, steamFriends, type Friend } from "../../lib/backend";

/** Steam friends who are online, players first; click one playing a game you own to select it. */
export function FriendsActivity({ owned, onPick }: { owned: Set<string>; onPick: (gameId: string) => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      keysStatus()
        .then((k) => (k.steam !== "none" ? steamFriends() : []))
        .then((f) => live && setFriends(f))
        .catch(() => live && setFriends([]));
    load();
    const id = window.setInterval(load, 120_000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, []);
  if (!friends || friends.length === 0) return null;
  const playing = friends.filter((f) => f.game).length;
  return (
    <div className="col-span-full mb-1">
      <div className="side-label">
        Friends online · {friends.length}
        {playing > 0 ? ` · ${playing} playing` : ""}
      </div>
      <div className="flex gap-[8px] overflow-x-auto pb-1">
        {friends.slice(0, 24).map((f) => {
          const gid = f.gameId ? `steam:${f.gameId}` : null;
          const mine = gid !== null && owned.has(gid);
          return (
            <button
              key={`${f.name}:${f.profile ?? ""}`}
              type="button"
              disabled={!mine}
              onClick={() => gid && onPick(gid)}
              title={f.game ? `${f.name} is playing ${f.game}${mine ? " (click to select it)" : ""}` : `${f.name} is ${f.status}`}
              className="friend-chip"
            >
              {f.avatar ? (
                <img src={f.avatar} alt="" className="h-8 w-8 rounded-[4px]" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--ae-slot)] text-[12px]">{f.name.slice(0, 1)}</span>
              )}
              <span className={`status-dot ${f.game ? "playing" : f.status}`} />
              <span className="flex min-w-0 flex-col text-left">
                <span className="truncate text-[12px] text-bone">{f.name}</span>
                <span className={`truncate text-[11px] ${f.game ? "text-[var(--ae-hilite)]" : "text-steel-3"}`}>{f.game ?? f.status}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
