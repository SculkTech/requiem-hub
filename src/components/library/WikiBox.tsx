import { useEffect, useState } from "react";
import { gameWiki, openInHubLink, type Wiki } from "../../lib/backend";
import type { Game } from "../../lib/types";
import { SmallButton } from "../Slab";

/** Review scores and links to fixes and save locations, from PCGamingWiki. */
export function WikiBox({ game }: { game: Game }) {
  const [wiki, setWiki] = useState<Wiki | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setWiki(null);
    setFailed(false);
    // Wait a moment, so flicking through the Library doesn't ask the wiki about every game.
    const t = window.setTimeout(
      () =>
        gameWiki(game.id)
          .then((w) => live && setWiki(w))
          .catch(() => live && setFailed(true)),
      800,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [game.id]);
  if (!wiki && !failed) return null;
  const links: [string, string][] = wiki
    ? [["Open wiki page", wiki.url], ...wiki.links]
    : [["Search PCGamingWiki", `https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}`]];
  return (
    <section className="flex flex-col gap-2" aria-label="PCGamingWiki">
      <div className="side-label">PCGamingWiki</div>
      {wiki && wiki.scores.length > 0 && (
        <div className="flex gap-2 text-center">
          {wiki.scores.map(([site, score]) => (
            <div key={site} className="terminal flex-1 px-2 py-1.5">
              <div className="text-[15px] font-semibold text-bone">{score}</div>
              <div className="text-[10px] uppercase tracking-wider text-steel-3">{site}</div>
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-[6px]">
        {links.map(([label, url]) => (
          <SmallButton key={label} onClick={() => openInHubLink(url)}>
            {label}
          </SmallButton>
        ))}
      </div>
    </section>
  );
}
