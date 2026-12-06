import { useEffect, useMemo, useState } from "react";
import { MINECRAFT, type Game } from "../../lib/types";
import { coverSrc } from "../../lib/backend";

export const isMc = (g: Game) => MINECRAFT.includes(g.source);
/** True when the cover is a picture the user picked (saved as "<id>~<time>.<ext>"). */
export const hasCustomArt = (g: Game) => /[\\/]art[\\/][^\\/]+~\d+\.\w+$/.test(g.coverPath ?? "");

/** Steam app id for store art: Steam games, and r2modman profiles of Steam games. */
export const steamArtId = (g: Game) => (g.source === "steam" || g.source === "r2modman" ? g.nativeId : "");

/** Local cover from Steam's cache, then Steam's CDN, then a text tile. */
export function Cover({ game, wide, mini }: { game: Game; wide?: boolean; mini?: boolean }) {
  const sources = useMemo(() => {
    const s: string[] = [];
    if (!wide && game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (wide && game.headerPath) s.push(coverSrc(game.headerPath)!);
    if (game.coverUrl) s.push(game.coverUrl);
    if (steamArtId(game)) {
      const base = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamArtId(game)}`;
      s.push(wide ? `${base}/header.jpg` : `${base}/library_600x900.jpg`);
      if (!wide) s.push(`${base}/header.jpg`);
    }
    return s;
  }, [game, wide]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [sources]);
  const aspect = wide ? "aspect-[460/215]" : "aspect-[2/3]";
  const square = isMc(game); // modpack logos are square
  if (i >= sources.length) {
    return (
      <div className={`pixel flex ${aspect} w-full items-center justify-center overflow-hidden bg-well p-2 text-center text-[11px] text-steel-3`}>{mini ? "" : game.title}</div>
    );
  }
  return (
    <img
      src={sources[i]}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setI((n) => n + 1)}
      className={`block ${aspect} w-full bg-well ${square ? "object-contain p-3" : "object-cover"}`}
    />
  );
}

/**
 * Detail banner: the game's own box art, centred over a blurred copy of itself.
 * (Steam's wide "header" file is sometimes an event image, like Dawn of War's rabbit.)
 */
export function Banner({ game }: { game: Game }) {
  const src = useMemo(() => {
    const s: string[] = [];
    if (game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (game.coverUrl) s.push(game.coverUrl);
    if (steamArtId(game)) s.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamArtId(game)}/library_600x900.jpg`);
    return s;
  }, [game]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [src]);
  if (i >= src.length) return <Cover game={game} wide />;
  return (
    <div className="relative aspect-[460/215] w-full overflow-hidden bg-well">
      <img src={src[i]} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-md" />
      <img src={src[i]} alt="" onError={() => setI((n) => n + 1)} className={`relative mx-auto block h-full ${isMc(game) ? "p-3 object-contain" : "object-contain"}`} />
    </div>
  );
}
