import { useEffect, useMemo, useState } from "react";
import { Cog } from "lucide-react";
import { keysStatus, steamFriends, type Friend } from "../../lib/backend";

const FAV_KEY = "hub.friendFavorites";
const friendKey = (f: Friend) => f.profile ?? f.name;
const loadFavs = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Steam friends who are online: favourites first, then players; click one playing a game you own to select it. */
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
  const [favs, setFavs] = useState<string[]>(loadFavs);
  const toggleFav = (k: string) =>
    setFavs((cur) => {
      const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
      localStorage.setItem(FAV_KEY, JSON.stringify(next));
      return next;
    });
  // Stable sort keeps the backend's order (players first) inside each group.
  const sorted = useMemo(() => [...(friends ?? [])].sort((a, b) => Number(favs.includes(friendKey(b))) - Number(favs.includes(friendKey(a)))), [friends, favs]);
  if (!friends || friends.length === 0) return null;
  const playing = friends.filter((f) => f.game).length;
  return (
    <div className="col-span-full mb-1">
      <div className="side-label">
        Friends online · {friends.length}
        {playing > 0 ? ` · ${playing} playing` : ""}
      </div>
      <div className="flex gap-[8px] overflow-x-auto pb-1">
        {sorted.slice(0, 24).map((f) => {
          const gid = f.gameId ? `steam:${f.gameId}` : null;
          const mine = gid !== null && owned.has(gid);
          const k = friendKey(f);
          const fav = favs.includes(k);
          return (
            <div key={k} className="friend-wrap">
              <button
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
              <button
                type="button"
                className={`friend-fav ${fav ? "on" : ""}`}
                onClick={() => toggleFav(k)}
                aria-pressed={fav}
                aria-label={fav ? `Unfavorite ${f.name}` : `Favorite ${f.name}`}
                title={fav ? "Remove from favorites" : "Favorite: always show first"}
              >
                <Cog size={14} strokeWidth={fav ? 2.5 : 1.75} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
