import { useEffect, useMemo, useState } from "react";
import { MINECRAFT, type Game } from "../../lib/types";
import { coverSrc } from "../../lib/backend";

export const isMc = (g: Game) => MINECRAFT.includes(g.source);
/** True when the cover (or banner) is a picture the user picked (saved as "<id>~<time>.<ext>"). */
export const hasCustomArt = (g: Game, banner = false) => /[\\/]art[\\/][^\\/]+~\d+\.\w+$/.test((banner ? g.headerPath : g.coverPath) ?? "");

/**
 * Online covers: the store's link, plus other sizes GOG serves the same picture in
 * (Galaxy's vertical cover as WebP, then JPG, then the original upload).
 */
export function onlineCovers(game: Game): string[] {
  const u = game.coverUrl;
  if (!u) return [];
  const m = /^(https:\/\/[^/]*gog-statics\.com\/[^_./]+)_glx_vertical_cover\.webp$/.exec(u);
  return m ? [u, `${m[1]}_glx_vertical_cover.jpg`, `${m[1]}.jpg`, `${m[1]}.png`] : [u];
}

/** Steam app id for store art: Steam games, and r2modman profiles of Steam games. */
export const steamArtId = (g: Game) => (g.source === "steam" || g.source === "r2modman" ? g.nativeId : "");

/** The first picture Cover would try, for colour picking. */
export function coverUrl(game: Game): string | undefined {
  if (game.coverPath) return coverSrc(game.coverPath);
  const online = onlineCovers(game)[0];
  if (online) return online;
  const id = steamArtId(game);
  return id ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg` : undefined;
}

/** Local cover from Steam's cache, then Steam's CDN, then a text tile. */
export function Cover({ game, wide, mini }: { game: Game; wide?: boolean; mini?: boolean }) {
  const sources = useMemo(() => {
    const s: string[] = [];
    if (!wide && game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (wide && game.headerPath) s.push(coverSrc(game.headerPath)!);
    s.push(...onlineCovers(game));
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
      onLoad={(e) => e.currentTarget.classList.add("loaded")}
      className={`fade-img block ${aspect} w-full bg-well ${square ? "object-contain p-3" : "object-cover"}`}
    />
  );
}

/**
 * Detail banner, Steam style: the wide library "hero" picture (yours, Steam's cached
 * one, or Steam's CDN) with the game's portrait cover over its corner. With no hero,
 * the cover sits centred over a blurred copy of itself.
 */
export function Banner({ game }: { game: Game }) {
  const id = steamArtId(game);
  const heroes = useMemo(() => {
    const s: string[] = [];
    if (game.headerPath) s.push(coverSrc(game.headerPath)!);
    if (game.headerUrl) s.push(game.headerUrl);
    if (id) s.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_hero.jpg`);
    return s;
  }, [game, id]);
  const covers = useMemo(() => {
    const s: string[] = [];
    if (game.coverPath) s.push(coverSrc(game.coverPath)!);
    s.push(...onlineCovers(game));
    if (id) s.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`);
    return s;
  }, [game, id]);
  const [h, setH] = useState(0);
  const [c, setC] = useState(0);
  useEffect(() => {
    setH(0);
    setC(0);
  }, [heroes, covers]);
  const cover = covers[c];
  const hero = heroes[h];
  if (!hero && !cover) return <Cover game={game} wide />;
  return (
    <div className="relative aspect-[16/10] max-h-[300px] w-full overflow-hidden bg-well">
      {hero ? (
        <img src={hero} alt="" aria-hidden="true" onError={() => setH((n) => n + 1)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <img src={cover} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-md" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--ae-panel)] via-transparent to-transparent" />
      {cover && (
        <img
          src={cover}
          alt=""
          onError={() => setC((n) => n + 1)}
          className={`absolute bottom-2 left-2 h-[70%] border border-[var(--ae-rim)] shadow-lg ${isMc(game) ? "aspect-square bg-well object-contain p-1" : "aspect-[2/3] object-cover"}`}
        />
      )}
    </div>
  );
}
