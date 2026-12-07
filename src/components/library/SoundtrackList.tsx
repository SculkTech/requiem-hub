import { useState } from "react";
import { Music, Pause, Play } from "lucide-react";
import type { Soundtrack } from "../../lib/types";
import { music, useMusic } from "../../lib/music";
import { coverSrc } from "../../lib/backend";
import { withCover } from "../../lib/playlists";
import { SongMenu, dragSongs } from "../music/SongMenu";

/** A soundtrack's tracks: click one to play it, or play them all. Music keeps going across screens. */
const mmss = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

export function SoundtrackList({ album, compact, label = "Soundtrack", menu }: { album: Soundtrack; compact?: boolean; label?: string; menu?: boolean }) {
  const m = useMusic();
  const full = menu ? withCover(album) : album.tracks;
  const [all, setAll] = useState(!compact);
  const mine = m.album?.appId === album.appId;
  const tracks = all ? album.tracks : album.tracks.slice(0, 6);
  return (
    <section className="flex flex-col gap-1" aria-label={`${album.title} tracks`}>
      <div className="flex items-center gap-2 text-[12px] text-steel-3">
        <Music size={14} aria-hidden="true" />
        <span className="flex-1 truncate">
          {label} · {album.tracks.length} tracks
        </span>
        <button type="button" className="nav-icon sm" onClick={() => (mine ? music.toggle() : music.play(album))} aria-label={mine && m.playing ? "Pause" : "Play soundtrack"}>
          {mine && m.playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
      </div>
      <ol className="flex flex-col">
        {tracks.map((t, i) => (
          <li key={t.path}>
            <div
              role="button"
              tabIndex={0}
              title={t.comment}
              className={`track-row cursor-pointer ${mine && m.index === i ? "on" : ""}`}
              onClick={() => music.play(album, i)}
              onKeyDown={(e) => e.key === "Enter" && music.play(album, i)}
              draggable={menu}
              onDragStart={(e) => dragSongs(e, [t.path])}
            >
              <span className="w-5 shrink-0 text-right text-[11px] text-steel-3">{t.number ?? i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{t.title}</span>
                {t.artist && t.artist !== album.artist && <span className="block truncate text-[11px] text-steel-3">{t.artist}</span>}
              </span>
              {t.seconds ? <span className="shrink-0 text-[11px] tabular-nums text-steel-3">{mmss(t.seconds)}</span> : null}
              {menu && <SongMenu track={full[i]} />}
            </div>
            {mine && m.index === i && t.comment && !compact && <p className="track-note">{t.comment}</p>}
          </li>
        ))}
      </ol>
      {!all && album.tracks.length > tracks.length && (
        <button type="button" className="track-row text-steel-3" onClick={() => setAll(true)}>
          Show all {album.tracks.length} tracks
        </button>
      )}
    </section>
  );
}

/** Grid tile for a soundtrack (Library → Soundtracks). */
export function SoundtrackTile({ album, selected, onSelect }: { album: Soundtrack; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" title={album.title} onClick={onSelect} onDoubleClick={() => music.play(album)} className={`slot text-left ${selected ? "selected" : ""}`}>
      <div className="flex aspect-square w-full items-center justify-center bg-well">
        {album.coverPath ? <img src={coverSrc(album.coverPath)} alt="" className="h-full w-full object-cover" /> : <Music size={36} className="text-steel-3" />}
      </div>
      <div className="truncate px-2 py-1.5 text-[12px] text-bone">{album.title}</div>
    </button>
  );
}
