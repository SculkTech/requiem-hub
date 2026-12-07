import { useEffect, useState } from "react";
import { openInHubLink, gameNews, type NewsItem } from "../../lib/backend";

const day = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Latest patch notes and announcements (games from other stores use the same game's Steam news). */
export function GameNews({ gameId }: { gameId: string }) {
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setItems(null);
    setAll(false);
    gameNews(gameId)
      .then((n) => live && setItems(n))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [gameId]);
  if (!items || items.length === 0) return null;
  const shown = all ? items : items.slice(0, 3);
  return (
    <section className="flex flex-col gap-1" aria-label="News">
      <div className="side-label">News</div>
      {shown.map((n) => (
        <button
          key={`${n.date}:${n.title}`}
          type="button"
          disabled={!n.url}
          onClick={() => n.url && openInHubLink(n.url)}
          className="news-row text-left"
          title={n.url ? "Read the full post" : undefined}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12px] text-bone">{n.title}</span>
            <span className="shrink-0 text-[10px] text-steel-3">{day(n.date)}</span>
          </div>
          {n.summary && <div className="line-clamp-2 text-[11px] text-steel-3">{n.summary}</div>}
        </button>
      ))}
      {items.length > 3 && (
        <button type="button" className="self-start text-[11px] text-steel-3 hover:text-bone" onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show ${items.length - 3} more`}
        </button>
      )}
    </section>
  );
}
