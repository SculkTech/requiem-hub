import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Game, TabId, Track, WishDeal } from "../lib/types";
import { errorText, gameLaunch, marketWishlist, myMusicScan, openInHubLink } from "../lib/backend";
import { music } from "../lib/music";
import { Cover } from "./library/art";

/** One search result: a game, mod setup, song, wishlist deal or screen. */
type Hit = { key: string; title: string; sub: string; kind: string; game?: Game; run: (open: boolean) => void };
const SCREENS: [TabId, string][] = [
  ["library", "Library"],
  ["stats", "Stats"],
  ["gallery", "Screenshots"],
  ["market", "Market"],
  ["mods", "Mods"],
  ["tools", "Tools"],
  ["music", "Music"],
  ["browser", "Browser"],
  ["community", "Community"],
  ["settings", "Settings"],
];
// Songs and deals are read once per session, the first time you search.
let songs: Track[] | null = null;
let deals: WishDeal[] | null = null;

/** Rough match: every typed word appears in the title (any order). Starts-with ranks first. */
function score(title: string, q: string) {
  const t = title.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => t.includes(w))) return -1;
  return (t.startsWith(words[0] ?? "") ? 2 : 0) + (t.includes(q.toLowerCase()) ? 1 : 0);
}

/**
 * Ctrl+K: one search box for games, mod setups, your songs, wishlist deals and screens.
 * Enter plays or opens the top pick; Shift+Enter (or Alt+Enter) opens a game in the
 * Library instead. Arrow keys move, Esc closes.
 */
export function QuickLaunch({
  games,
  onClose,
  onOpen,
  onTab,
  onError,
}: {
  games: Game[];
  onClose: () => void;
  onOpen: (id: string) => void;
  onTab: (t: TabId) => void;
  onError: (m: string) => void;
}) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const [, bump] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const typed = q.trim().length >= 2;
  useEffect(() => {
    if (!typed) return;
    if (!songs) {
      songs = [];
      myMusicScan()
        .then((m) => {
          songs = m.albums.flatMap((a) => a.tracks.map((t) => ({ ...t, cover: t.cover ?? a.coverPath ?? null, album: t.album ?? a.title })));
          bump((n) => n + 1);
        })
        .catch(() => {});
    }
    if (!deals) {
      deals = [];
      marketWishlist()
        .then((d) => {
          deals = d;
          bump((n) => n + 1);
        })
        .catch(() => {});
    }
  }, [typed]);
  const playGame = (g: Game, open: boolean) => {
    if (open || !(g.installed || g.launch.type === "uri")) onOpen(g.id);
    else gameLaunch(g.id).catch((e) => onError(errorText(e)));
  };
  const list = useMemo((): Hit[] => {
    const asGame = (g: Game): Hit =>
      g.source === "r2modman"
        ? { key: g.id, title: g.title, sub: g.subtitle ?? "Mod profile", kind: "Mods", game: g, run: () => onTab("mods") }
        : { key: g.id, title: g.title, sub: g.installed ? (g.subtitle ?? "Installed") : "Not installed: opens in the Library", kind: "Game", game: g, run: (o) => playGame(g, o) };
    const query = q.trim();
    if (!query)
      return [...games]
        .filter((g) => g.source !== "r2modman")
        .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
        .slice(0, 8)
        .map(asGame);
    const rank = <T,>(items: T[], name: (x: T) => string, max: number) =>
      items
        .map((x) => ({ x, s: score(name(x), query) }))
        .filter((r) => r.s >= 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, max)
        .map((r) => r.x);
    return [
      ...rank(games, (g) => g.title, 8)
        .sort((a, b) => (a.source === "r2modman" ? 1 : 0) - (b.source === "r2modman" ? 1 : 0))
        .map(asGame),
      ...rank(SCREENS, ([, n]) => n, 2).map(([id, n]): Hit => ({ key: `tab:${id}`, title: n, sub: "Go to this screen", kind: "Screen", run: () => onTab(id) })),
      ...(typed ? rank(songs ?? [], (t) => `${t.title} ${t.artist ?? ""} ${t.album ?? ""}`, 5) : []).map(
        (t): Hit => ({ key: `song:${t.path}`, title: t.title, sub: [t.artist, t.album].filter(Boolean).join(" · "), kind: "Song", run: () => music.playList([t], 0, t.title) }),
      ),
      ...(typed ? rank(deals ?? [], (d) => d.title, 4) : []).map(
        (d): Hit => ({
          key: `deal:${d.id}`,
          title: d.title,
          sub: `Wishlist · ${d.price ?? "no price"}${d.discountPct ? ` (−${d.discountPct}%)` : ""}`,
          kind: "Deal",
          run: () => openInHubLink(d.url),
        }),
      ),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games, q, typed, songs, deals]);
  useEffect(() => setI(0), [q]);
  const go = (h: Hit | undefined, open: boolean) => {
    if (!h) return;
    onClose();
    h.run(open);
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink/60 pt-[14vh]" onClick={onClose}>
      <div className="pop-in terminal solid flex h-fit w-[560px] max-w-[92vw] flex-col gap-2 p-3" role="dialog" aria-label="Search everything" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <Search size={18} className="text-brass-4" />
          <input
            ref={box}
            className="field flex-1 text-[15px]"
            placeholder="Search games, mods, songs, deals and screens"
            value={q}
            aria-label="Search"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setI((n) => Math.min(list.length - 1, n + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setI((n) => Math.max(0, n - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(list[i], e.shiftKey || e.altKey);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
          />
        </div>
        <ul className="flex flex-col gap-[2px]">
          {list.map((h, n) => (
            <li key={h.key}>
              <button type="button" className={`quick-row ${n === i ? "on" : ""}`} onMouseEnter={() => setI(n)} onClick={(e) => go(h, e.shiftKey)}>
                <span className="w-16 shrink-0 overflow-hidden rounded-[3px]">
                  {h.game ? <Cover game={h.game} wide mini /> : <span className="pixel block py-2 text-center text-[10px] text-steel-3">{h.kind}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-bone">{h.title}</span>
                  <span className="block truncate text-[11px] text-steel-3">{h.sub}</span>
                </span>
                {n === i && (
                  <span className="pixel text-[10px] text-brass-4">
                    {h.kind === "Game" && (h.game?.installed || h.game?.launch.type === "uri") ? "Enter: play" : "Enter: open"}
                  </span>
                )}
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-2 text-[12px] text-steel-3">Nothing matches "{q}".</li>}
        </ul>
        <div className="text-[11px] text-steel-3">↑ ↓ to move · Enter to play or open · Shift+Enter to open a game in the Library · Esc to close</div>
      </div>
    </div>
  );
}
