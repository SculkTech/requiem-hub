import { useEffect, useMemo, useState } from "react";
import { Cog } from "lucide-react";
import { keysStatus, steamFriends, type Friend } from "../../lib/backend";
import { useUserData } from "../../lib/userdata";
import { SharedGames } from "./SharedGames";
import type { Game } from "../../lib/types";

const friendKey = (f: Friend) => f.profile ?? f.name;

/** Steam friends who are online: favourites first, then players; click one playing a game you own to select it. */
export function FriendsActivity({ owned, games, onPick }: { owned: Set<string>; games: Game[]; onPick: (gameId: string) => void }) {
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
  const [rawFavs, setFavs] = useUserData<string[]>("friendFavorites", []);
  const favs = useMemo(() => (Array.isArray(rawFavs) ? rawFavs.filter((x) => typeof x === "string") : []), [rawFavs]);
  const toggleFav = (k: string) => setFavs(favs.includes(k) ? favs.filter((x) => x !== k) : [...favs, k]);
  const [common, setCommon] = useState<Friend | null>(null);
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
                onClick={() => (mine && gid ? onPick(gid) : f.steamid && setCommon(f))}
                onContextMenu={(e) => {
                  if (!f.steamid) return;
                  e.preventDefault();
                  setCommon(f);
                }}
                title={
                  (f.game ? `${f.name} is playing ${f.game}${mine ? " (click to select it)" : ""}` : `${f.name} is ${f.status}`) +
                  (f.steamid ? (mine ? " · right-click: games you both own" : " · click: games you both own") : "")
                }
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
      {common && common.steamid && (
        <SharedGames
          friend={common}
          games={games}
          onClose={() => setCommon(null)}
          onPick={(id) => {
            setCommon(null);
            onPick(id);
          }}
        />
      )}
    </div>
  );
}
