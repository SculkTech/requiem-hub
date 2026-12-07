import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Play, PlusCircle, X } from "lucide-react";
import type { Game } from "../../lib/types";
import { openInHubLink, gameNews, type NewsItem } from "../../lib/backend";
import { newId, type Shelf, type ShelfSource } from "../../lib/userdata";
import { Cover } from "./art";
import { GameTile } from "./GameTile";

type Sort = NonNullable<Shelf["sort"]>;
const BY: Record<Sort, (a: Game, b: Game) => number> = {
  recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
  name: (a, b) => a.title.localeCompare(b.title),
  hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
};
const SORT_NAME: Record<Sort, string> = { recent: "Last played", name: "Alphabetical", hours: "Hours played" };
export type ShelfOption = { src: ShelfSource; name: string; games: Game[] };

const hrs = (m?: number | null) => (!m ? "0 hrs" : m < 60 ? `${m} min` : `${(m / 60).toFixed(1)} hrs`);
/** "Today", "Yesterday", "This week", or the month, like Steam's recent shelf. */
function when(secs?: number | null) {
  if (!secs) return "";
  const d = new Date(secs * 1000);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "This week";
  return d.toLocaleDateString(undefined, { month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** A row that scrolls sideways, with arrow buttons like Steam's shelves. */
function Row({ children, gap = 12 }: { children: ReactNode; gap?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const by = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="home-row-wrap">
      <button type="button" className="home-arrow left" onClick={() => by(-1)} aria-label="Scroll left">
        <ChevronLeft size={22} />
      </button>
      <div ref={ref} className="home-row" style={{ gap }}>
        {children}
      </div>
      <button type="button" className="home-arrow right" onClick={() => by(1)} aria-label="Scroll right">
        <ChevronRight size={22} />
      </button>
    </div>
  );
}

// News for the games you played lately, kept for the session.
const newsCache = new Map<string, NewsItem | null>();
const MC_LIKE = ["curseforge", "prism", "modrinth", "r2modman"];

/** WHAT'S NEW: the latest news or patch notes for the games you played most recently (any store). */
function WhatsNew({ games, onSelect }: { games: Game[]; onSelect: (id: string) => void }) {
  const recent = games
    .filter((g) => g.lastPlayed && !MC_LIKE.includes(g.source))
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    .slice(0, 8);
  const key = recent.map((g) => g.id).join(",");
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      for (const id of key.split(",").filter(Boolean)) {
        if (newsCache.has(id)) continue;
        newsCache.set(id, null);
        const items = await gameNews(id).catch(() => []);
        newsCache.set(id, items[0] ?? null);
        if (live) bump((n) => n + 1);
      }
    })();
    return () => {
      live = false;
    };
  }, [key]);
  const cards = recent
    .map((g) => ({ g, n: newsCache.get(g.id) }))
    .filter((x): x is { g: Game; n: NewsItem } => !!x.n)
    .sort((a, b) => b.n.date - a.n.date);
  if (cards.length === 0) return null;
  return (
    <section className="home-section" aria-label="What's new">
      <div className="home-head">
        <span className="home-title">What's New</span>
      </div>
      <Row gap={14}>
        {cards.map(({ g, n }) => (
          <button
            key={g.id}
            type="button"
            className="news-card"
            onClick={() => (n.url ? openInHubLink(n.url) : onSelect(g.id))}
            title={n.url ? "Read it in the hub's browser" : g.title}
          >
            <span className="text-[11px] text-steel-3">{when(n.date)}</span>
            <span className="news-art">
              <Cover game={g} wide />
            </span>
            <span className="line-clamp-2 text-[13px] leading-snug text-bone">{n.title}</span>
            <span className="news-game">{g.title}</span>
          </button>
        ))}
      </Row>
    </section>
  );
}

/** RECENT GAMES: the last one big (with its play time and a Play button), then the rest. */
function Recent({ games, selectedId, onSelect, onPlay }: { games: Game[]; selectedId?: string; onSelect: (id: string) => void; onPlay: (g: Game) => void }) {
  if (games.length === 0) return null;
  const [first, ...rest] = games;
  return (
    <section className="home-section" aria-label="Recent games">
      <div className="home-head">
        <span className="home-title">Recent Games</span>
      </div>
      <Row>
        <div className="flex shrink-0 flex-col gap-1">
          <span className="text-[11px] text-steel-3">{when(first.lastPlayed)}</span>
          <div className={`recent-big slot ${first.id === selectedId ? "selected" : ""}`} onClick={() => onSelect(first.id)} onDoubleClick={() => onPlay(first)}>
            <Cover game={first} wide />
            <div className="recent-big-bar">
              <button
                type="button"
                className="recent-play"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlay(first);
                }}
                aria-label={`Play ${first.title}`}
              >
                <Play size={22} fill="currentColor" />
              </button>
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-steel-3">Time played</div>
                <div className="truncate text-[12px] text-bone">{first.title}</div>
                <div className="text-[11px] text-steel-3">Total: {hrs(first.playtimeMinutes)}</div>
              </div>
            </div>
          </div>
        </div>
        {rest.map((g, i) => (
          <div key={g.id} className="flex w-[calc(var(--cover,140px)_+_10px)] shrink-0 flex-col gap-1">
            <span className="h-[15px] text-[11px] text-steel-3">{when(g.lastPlayed) !== when(rest[i - 1]?.lastPlayed ?? first.lastPlayed) ? when(g.lastPlayed) : ""}</span>
            <GameTile game={g} selected={g.id === selectedId} onSelect={() => onSelect(g.id)} onPlay={() => onPlay(g)} label={false} />
          </div>
        ))}
      </Row>
    </section>
  );
}

/**
 * HOME: Steam-style library home. What's New, Recent Games, then your shelves (collections
 * and lists) with Sort by. Add a shelf from the button; remove one with its ×.
 */
export function HomeView(props: {
  games: Game[];
  recent: Game[];
  shelves: Shelf[];
  onShelves: (s: Shelf[]) => void;
  options: ShelfOption[];
  favorites: Set<string>;
  selectedId?: string;
  onSelect: (id: string) => void;
  onPlay: (g: Game) => void;
  onOpenGroup: (src: ShelfSource) => void;
  extra?: ReactNode;
}) {
  const { shelves, onShelves } = props;
  const [adding, setAdding] = useState(false);
  const unused = props.options.filter((o) => !shelves.some((s) => s.src === o.src));
  return (
    <div className="home min-h-0 min-w-0 flex-1 overflow-y-auto">
      <WhatsNew games={props.games} onSelect={props.onSelect} />
      <div className="flex justify-center py-1">
        {adding ? (
          <select
            className="field w-72"
            autoFocus
            value=""
            aria-label="Add a shelf"
            onBlur={() => setAdding(false)}
            onChange={(e) => {
              const src = e.target.value as ShelfSource;
              if (src) onShelves([{ id: newId(), src }, ...shelves]);
              setAdding(false);
            }}
          >
            <option value="">Pick what the shelf shows…</option>
            {unused.map((o) => (
              <option key={o.src} value={o.src}>
                {o.name}
              </option>
            ))}
          </select>
        ) : (
          <button type="button" className="add-shelf" onClick={() => setAdding(true)} disabled={unused.length === 0}>
            <PlusCircle size={16} /> Add shelf
          </button>
        )}
      </div>
      <Recent games={props.recent} selectedId={props.selectedId} onSelect={props.onSelect} onPlay={props.onPlay} />
      {props.extra}
      {shelves.map((s) => {
        const o = props.options.find((x) => x.src === s.src);
        if (!o) return null;
        const sort = s.sort ?? "recent";
        const list = [...o.games].sort(BY[sort]);
        const installed = o.games.filter((g) => g.installed).length;
        return (
          <section key={s.id} className="home-section" aria-label={o.name}>
            <div className="home-head">
              <button type="button" className="home-title hover:text-brass-4" onClick={() => props.onOpenGroup(s.src)} title="See them all">
                {o.name}{" "}
                <span className="text-steel-3">
                  ({installed}/{o.games.length})
                </span>
              </button>
              <span className="ml-4 text-[11px] uppercase tracking-wider text-steel-3">Sort by</span>
              <select
                className="field home-sort"
                value={sort}
                aria-label={`Sort ${o.name}`}
                onChange={(e) => onShelves(shelves.map((x) => (x.id === s.id ? { ...x, sort: e.target.value as Sort } : x)))}
              >
                {(Object.keys(SORT_NAME) as Sort[]).map((k) => (
                  <option key={k} value={k}>
                    {SORT_NAME[k]}
                  </option>
                ))}
              </select>
              <span className="home-rule" />
              <button
                type="button"
                className="p-1 text-steel-3 hover:text-bone"
                onClick={() => onShelves(shelves.filter((x) => x.id !== s.id))}
                title="Remove this shelf"
                aria-label={`Remove ${o.name} shelf`}
              >
                <X size={15} />
              </button>
            </div>
            {list.length === 0 ? (
              <div className="px-1 py-3 text-[12px] text-steel-3">
                {s.src === "playnext" ? "Nothing queued. Press Play next on a game to add it here." : "No games here yet. Drag games onto it in the list on the left."}
              </div>
            ) : (
              <Row>
                {list.slice(0, 200).map((g) => (
                  <div key={g.id} className="w-[calc(var(--cover,140px)_+_10px)] shrink-0">
                    <GameTile
                      game={g}
                      fav={props.favorites.has(g.id)}
                      selected={g.id === props.selectedId}
                      onSelect={() => props.onSelect(g.id)}
                      onPlay={() => props.onPlay(g)}
                      label={false}
                    />
                  </div>
                ))}
              </Row>
            )}
          </section>
        );
      })}
    </div>
  );
}
