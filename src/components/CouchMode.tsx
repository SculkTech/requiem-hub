import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Game, WishDeal } from "../lib/types";
import { coverSrc, errorText, gameLaunch, marketWishlist, openInHubLink, screenshotsList } from "../lib/backend";
import { Cover } from "./library/art";
import { ShotViewer, type ViewShot } from "./ShotViewer";

type View = "games" | "deals" | "shots";
const VIEWS: View[] = ["games", "deals", "shots"];
const VIEW_NAME: Record<View, string> = { games: "Games", deals: "Deals", shots: "Screenshots" };
const GRID_COLS: Record<View, number> = { games: 1, deals: 4, shots: 5 };

type Row = { title: string; games: Game[] };

/** Gamepad buttons (standard mapping) and how long a held direction waits before repeating. */
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };
const FIRST_REPEAT_MS = 380;
const REPEAT_MS = 120;

/**
 * Couch mode: a big-screen layout for the TV, driven by a controller (or the arrow keys).
 * D-pad or left stick moves, A plays, Y adds or removes a favorite, B leaves.
 * LB / RB (or Q / E) switch between Games, Deals (your wishlist) and Screenshots.
 */
export function CouchMode({
  games,
  favorites,
  onFavorite,
  onClose,
  onError,
}: {
  games: Game[];
  favorites: string[];
  onFavorite: (id: string) => void;
  onClose: () => void;
  onError: (m: string) => void;
}) {
  const rows: Row[] = useMemo(() => {
    const playable = games.filter((g) => g.installed || g.launch.type === "uri");
    const recent = [...playable]
      .filter((g) => g.lastPlayed)
      .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
      .slice(0, 12);
    const fav = playable.filter((g) => favorites.includes(g.id));
    const installed = games.filter((g) => g.installed).sort((a, b) => a.title.localeCompare(b.title));
    return [
      { title: "Continue playing", games: recent },
      { title: "Favorites", games: fav },
      { title: "Installed", games: installed },
    ].filter((r) => r.games.length > 0);
  }, [games, favorites]);

  const [view, setView] = useState<View>("games");
  const [deals, setDeals] = useState<WishDeal[] | null>(null);
  const [shots, setShots] = useState<ViewShot[] | null>(null);
  const [cell, setCell] = useState<Record<View, number>>({ games: 0, deals: 0, shots: 0 });
  const [viewing, setViewing] = useState<number | null>(null);
  // Load deals and screenshots the first time their view opens.
  useEffect(() => {
    if (view === "deals" && deals === null)
      marketWishlist()
        .then((d) => setDeals([...d].sort((a, b) => b.discountPct - a.discountPct)))
        .catch(() => setDeals([]));
    if (view === "shots" && shots === null)
      screenshotsList()
        .then((gs) =>
          setShots(
            gs
              .flatMap((g) => g.shots.map((s) => ({ path: s.path, thumb: s.thumb, taken: s.taken, label: g.title || `Steam app ${g.appId}` })))
              .sort((a, b) => b.taken - a.taken)
              .slice(0, 400),
          ),
        )
        .catch(() => setShots([]));
  }, [view, deals, shots]);
  const gridLen = view === "deals" ? (deals?.length ?? 0) : view === "shots" ? (shots?.length ?? 0) : 0;
  const switchView = useCallback((d: number) => {
    setViewing(null);
    setView((v) => VIEWS[(VIEWS.indexOf(v) + d + VIEWS.length) % VIEWS.length]);
  }, []);

  const [pos, setPos] = useState({ row: 0, col: 0 });
  const row = rows[Math.min(pos.row, rows.length - 1)];
  const game = row?.games[Math.min(pos.col, row.games.length - 1)];
  const tiles = useRef(new Map<string, HTMLButtonElement>());

  const moveGames = useCallback(
    (dr: number, dc: number) =>
      setPos((p) => {
        const r = Math.max(0, Math.min(rows.length - 1, p.row + dr));
        const len = rows[r]?.games.length ?? 1;
        const c = dr !== 0 ? Math.min(p.col, len - 1) : Math.max(0, Math.min(len - 1, p.col + dc));
        return { row: r, col: c };
      }),
    [rows],
  );
  const move = useCallback(
    (dr: number, dc: number) => {
      if (view === "games") return moveGames(dr, dc);
      if (viewing !== null) {
        if (dc) setViewing((i) => (i === null ? i : Math.max(0, Math.min(gridLen - 1, i + dc))));
        return;
      }
      const cols = GRID_COLS[view];
      setCell((c) => {
        const n = c[view] + dc + dr * cols;
        return { ...c, [view]: n < 0 || n >= gridLen ? c[view] : n };
      });
    },
    [view, viewing, gridLen, moveGames],
  );
  const play = useCallback(() => {
    if (view === "games") {
      if (game) gameLaunch(game.id).catch((e) => onError(errorText(e)));
    } else if (view === "deals") {
      const d = deals?.[cell.deals];
      if (d) {
        onClose();
        openInHubLink(d.url);
      }
    } else if (shots?.length) setViewing((v) => (v === null ? cell.shots : v));
  }, [view, game, deals, shots, cell, onError, onClose]);
  /** B: close the open picture first, then leave couch mode. */
  const back = useCallback(() => (viewing !== null ? setViewing(null) : onClose()), [viewing, onClose]);

  // Keep the chosen tile in view, gliding to it.
  useEffect(() => {
    if (view === "games" && row && game) tiles.current.get(`${row.title}:${game.id}`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    else if (view !== "games") tiles.current.get(`${view}:${cell[view]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [row, game, view, cell]);

  // Keyboard (the picture viewer handles its own keys while it's open).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (viewing !== null) {
        if (e.key === "Escape" || e.key === "Backspace") {
          e.preventDefault();
          e.stopPropagation();
          setViewing(null);
        }
        return;
      }
      const k: Record<string, () => void> = {
        ArrowLeft: () => move(0, -1),
        ArrowRight: () => move(0, 1),
        ArrowUp: () => move(-1, 0),
        ArrowDown: () => move(1, 0),
        Enter: play,
        Escape: onClose,
        Backspace: onClose,
        f: () => view === "games" && game && onFavorite(game.id),
        q: () => switchView(-1),
        e: () => switchView(1),
        Tab: () => switchView(e.shiftKey ? -1 : 1),
      };
      if (k[e.key]) {
        e.preventDefault();
        e.stopPropagation();
        k[e.key]();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [move, play, onClose, onFavorite, game, view, viewing, switchView]);

  // Controller: read the pads every frame; held directions repeat like a console menu.
  const fav = () => view === "games" && game && onFavorite(game.id);
  const actions = useRef({ move, play, onClose: back, fav, switchView });
  actions.current = { move, play, onClose: back, fav, switchView };
  useEffect(() => {
    let raf = 0;
    const held = new Map<string, number>(); // input -> time it may fire next
    const was = new Set<number>();
    const tick = (now: number) => {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected);
      if (pad) {
        const btn = (i: number) => !!pad.buttons[i]?.pressed;
        const [x = 0, y = 0] = pad.axes;
        const dirs: [string, boolean, () => void][] = [
          ["l", btn(PAD.left) || x < -0.5, () => actions.current.move(0, -1)],
          ["r", btn(PAD.right) || x > 0.5, () => actions.current.move(0, 1)],
          ["u", btn(PAD.up) || y < -0.5, () => actions.current.move(-1, 0)],
          ["d", btn(PAD.down) || y > 0.5, () => actions.current.move(1, 0)],
        ];
        for (const [id, on, go] of dirs) {
          if (!on) held.delete(id);
          else if (!held.has(id)) {
            go();
            held.set(id, now + FIRST_REPEAT_MS);
          } else if (now >= held.get(id)!) {
            go();
            held.set(id, now + REPEAT_MS);
          }
        }
        // Face buttons fire once per press.
        const press: [number, () => void][] = [
          [PAD.a, () => actions.current.play()],
          [PAD.b, () => actions.current.onClose()],
          [PAD.y, () => actions.current.fav()],
          [PAD.lb, () => actions.current.switchView(-1)],
          [PAD.rb, () => actions.current.switchView(1)],
        ];
        for (const [b, go] of press) {
          if (btn(b) && !was.has(b)) go();
          if (btn(b)) was.add(b);
          else was.delete(b);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const deal = view === "deals" ? deals?.[cell.deals] : undefined;
  const shot = view === "shots" ? shots?.[cell.shots] : undefined;
  const hero =
    view === "deals"
      ? deal?.image
      : view === "shots"
        ? shot
          ? coverSrc(shot.path)
          : undefined
        : game?.headerPath
          ? coverSrc(game.headerPath)
          : game?.coverPath
            ? coverSrc(game.coverPath)
            : game?.coverUrl;
  return (
    <div className="couch fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--color-ink)]" role="dialog" aria-label="Couch mode">
      {hero && <img key={hero} src={hero} alt="" aria-hidden="true" className="couch-hero absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-ink)] via-[color-mix(in_srgb,var(--color-ink)_70%,transparent)] to-transparent" />
      <header className="relative flex items-center gap-4 px-12 pt-8">
        <span className="pixel text-[22px] text-brass-4">Requiem</span>
        <nav className="ml-6 flex items-center gap-2" aria-label="Couch views">
          <span className="text-[12px] text-steel-3">LB</span>
          {VIEWS.map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} className={`couch-tab ${v === view ? "on" : ""}`}>
              {VIEW_NAME[v]}
            </button>
          ))}
          <span className="text-[12px] text-steel-3">RB</span>
        </nav>
        <span className="ml-auto text-[13px] text-steel-3">
          {view === "games" ? "Ⓐ Play · Ⓨ Favorite · Ⓑ Leave" : view === "deals" ? "Ⓐ Open in the store · Ⓑ Leave" : "Ⓐ View · ◀ ▶ Step · Ⓑ Back"}
        </span>
      </header>
      {view !== "games" && (
        <CouchGrid view={view} deals={deals} shots={shots} index={cell[view]} onPick={(i) => setCell((c) => ({ ...c, [view]: i }))} onActivate={play} tiles={tiles.current} />
      )}
      {view === "shots" && viewing !== null && shots && <ShotViewer shots={shots} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} onError={onError} />}
      <div className={`relative px-12 pt-10 ${view === "games" ? "" : "hidden"}`}>
        <div className="pixel text-[40px] leading-tight text-bone drop-shadow-lg">{game?.title ?? "No games to show"}</div>
        <div className="mt-1 text-[15px] text-steel-3">
          {game?.playtimeMinutes ? `${Math.round(game.playtimeMinutes / 60)} hours played` : "Not played yet"}
          {favorites.includes(game?.id ?? "") ? " · ⚙ Favorite" : ""}
        </div>
      </div>
      <div className={`relative mt-auto flex flex-col gap-6 overflow-y-hidden pb-10 ${view === "games" ? "" : "hidden"}`}>
        {rows.map((r, ri) => (
          <section key={r.title} aria-label={r.title}>
            <div className={`px-12 pb-2 text-[15px] ${ri === pos.row ? "text-bone" : "text-steel-3"}`}>{r.title}</div>
            <div className="couch-row flex gap-4 overflow-x-auto px-12 py-3">
              {r.games.map((g, ci) => {
                const on = ri === pos.row && ci === Math.min(pos.col, r.games.length - 1);
                return (
                  <button
                    key={g.id}
                    ref={(el) => {
                      if (el) tiles.current.set(`${r.title}:${g.id}`, el);
                    }}
                    type="button"
                    onClick={() => setPos({ row: ri, col: ci })}
                    onDoubleClick={play}
                    className={`couch-tile slot w-[170px] shrink-0 ${on ? "on" : ""}`}
                    aria-current={on}
                  >
                    <Cover game={g} />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Deals or screenshots as a big grid you move through with the D-pad. */
function CouchGrid({
  view,
  deals,
  shots,
  index,
  onPick,
  onActivate,
  tiles,
}: {
  view: "deals" | "shots";
  deals: WishDeal[] | null;
  shots: (ViewShot & { thumb?: string | null })[] | null;
  index: number;
  onPick: (i: number) => void;
  onActivate: () => void;
  tiles: Map<string, HTMLButtonElement>;
}) {
  const list = view === "deals" ? deals : shots;
  if (list === null) return <div className="relative px-12 pt-10 text-[18px] text-steel-3">Loading…</div>;
  if (list.length === 0)
    return <div className="relative px-12 pt-10 text-[18px] text-steel-3">{view === "deals" ? "Your Steam wishlist is empty (or private)." : "No Steam screenshots yet."}</div>;
  return (
    <div className="relative mt-4 grid flex-1 auto-rows-min gap-5 overflow-y-auto px-12 py-6" style={{ gridTemplateColumns: `repeat(${GRID_COLS[view]}, minmax(0, 1fr))` }}>
      {view === "deals"
        ? deals!.map((d, i) => (
            <button
              key={d.id}
              ref={(el) => {
                if (el) tiles.set(`deals:${i}`, el);
              }}
              type="button"
              onClick={() => onPick(i)}
              onDoubleClick={onActivate}
              className={`couch-tile slot flex flex-col text-left ${i === index ? "on" : ""}`}
            >
              {d.image ? <img src={d.image} alt="" className="block aspect-[460/215] w-full object-cover" /> : <div className="aspect-[460/215] w-full bg-well" />}
              <div className="flex items-center gap-2 px-3 py-2 text-[15px]">
                <span className="truncate text-bone">{d.title}</span>
                {d.discountPct > 0 && <span className="ml-auto shrink-0 text-ok">-{d.discountPct}%</span>}
                <span className={`${d.discountPct > 0 ? "" : "ml-auto"} shrink-0 text-pale`}>{d.compare?.best?.price ?? d.price ?? ""}</span>
              </div>
            </button>
          ))
        : shots!.map((s, i) => (
            <button
              key={s.path}
              ref={(el) => {
                if (el) tiles.set(`shots:${i}`, el);
              }}
              type="button"
              onClick={() => onPick(i)}
              onDoubleClick={onActivate}
              className={`couch-tile slot overflow-hidden ${i === index ? "on" : ""}`}
              title={s.label}
            >
              <img
                src={coverSrc(s.thumb ?? s.path)}
                alt=""
                loading="lazy"
                onLoad={(e) => e.currentTarget.classList.add("loaded")}
                className="fade-img block aspect-video w-full bg-well object-cover"
              />
            </button>
          ))}
    </div>
  );
}
