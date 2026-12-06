import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Game } from "../lib/types";
import { coverSrc, errorText, gameLaunch } from "../lib/backend";
import { Cover } from "./library/art";

type Row = { title: string; games: Game[] };

/** Gamepad buttons (standard mapping) and how long a held direction waits before repeating. */
const PAD = { a: 0, b: 1, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };
const FIRST_REPEAT_MS = 380;
const REPEAT_MS = 120;

/**
 * Couch mode: a big-screen layout for the TV, driven by a controller (or the arrow keys).
 * D-pad or left stick moves, A plays, Y adds or removes a favorite, B leaves.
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

  const [pos, setPos] = useState({ row: 0, col: 0 });
  const row = rows[Math.min(pos.row, rows.length - 1)];
  const game = row?.games[Math.min(pos.col, row.games.length - 1)];
  const tiles = useRef(new Map<string, HTMLButtonElement>());

  const move = useCallback(
    (dr: number, dc: number) =>
      setPos((p) => {
        const r = Math.max(0, Math.min(rows.length - 1, p.row + dr));
        const len = rows[r]?.games.length ?? 1;
        const c = dr !== 0 ? Math.min(p.col, len - 1) : Math.max(0, Math.min(len - 1, p.col + dc));
        return { row: r, col: c };
      }),
    [rows],
  );
  const play = useCallback(() => {
    if (game) gameLaunch(game.id).catch((e) => onError(errorText(e)));
  }, [game, onError]);

  // Keep the chosen tile in view, gliding to it.
  useEffect(() => {
    if (row && game) tiles.current.get(`${row.title}:${game.id}`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [row, game]);

  // Keyboard.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k: Record<string, () => void> = {
        ArrowLeft: () => move(0, -1),
        ArrowRight: () => move(0, 1),
        ArrowUp: () => move(-1, 0),
        ArrowDown: () => move(1, 0),
        Enter: play,
        Escape: onClose,
        Backspace: onClose,
        f: () => game && onFavorite(game.id),
      };
      if (k[e.key]) {
        e.preventDefault();
        e.stopPropagation();
        k[e.key]();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [move, play, onClose, onFavorite, game]);

  // Controller: read the pads every frame; held directions repeat like a console menu.
  const actions = useRef({ move, play, onClose, fav: () => game && onFavorite(game.id) });
  actions.current = { move, play, onClose, fav: () => game && onFavorite(game.id) };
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

  const hero = game?.headerPath ? coverSrc(game.headerPath) : game?.coverPath ? coverSrc(game.coverPath) : game?.coverUrl;
  return (
    <div className="couch fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--color-ink)]" role="dialog" aria-label="Couch mode">
      {hero && <img key={hero} src={hero} alt="" aria-hidden="true" className="couch-hero absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-ink)] via-[color-mix(in_srgb,var(--color-ink)_70%,transparent)] to-transparent" />
      <header className="relative flex items-center gap-4 px-12 pt-8">
        <span className="pixel text-[22px] text-brass-4">Requiem</span>
        <span className="text-[13px] text-steel-3">Couch mode</span>
        <span className="ml-auto text-[13px] text-steel-3">Ⓐ Play · Ⓨ Favorite · Ⓑ Leave</span>
      </header>
      <div className="relative px-12 pt-10">
        <div className="pixel text-[40px] leading-tight text-bone drop-shadow-lg">{game?.title ?? "No games to show"}</div>
        <div className="mt-1 text-[15px] text-steel-3">
          {game?.playtimeMinutes ? `${Math.round(game.playtimeMinutes / 60)} hours played` : "Not played yet"}
          {favorites.includes(game?.id ?? "") ? " · ⚙ Favorite" : ""}
        </div>
      </div>
      <div className="relative mt-auto flex flex-col gap-6 overflow-y-hidden pb-10">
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
